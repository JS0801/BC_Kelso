/**
 * @NApiVersion 2.1
 * @NScriptType UserEventScript
 * @description Auto-numbering script for Mullins Mechanical POs.
 * Supports both regular and subcontract POs, fills missing numbers,
 * and ensures continuous numbering per project prefix (PO or SC).
 */

define(['N/record', 'N/search'], function (record, search) {

    function beforeLoad(scriptContext) {
    }

    function beforeSubmit(scriptContext) {
        try {
            var formRegular = 329;      // BC - Purchase Order form internal ID
            var formSubcontract = 338;  // BC - Subcontract PO form internal ID
            var mullinsSubsidiary = 13; // Only apply to Mullins Mechanical

            // Only run on CREATE or EDIT
            if (scriptContext.type !== scriptContext.UserEventType.CREATE &&
                scriptContext.type !== scriptContext.UserEventType.EDIT) {
                return;
            }

            var poRec = scriptContext.newRecord;
            var subsidiary = poRec.getValue({fieldId: 'subsidiary'});
            if (subsidiary != mullinsSubsidiary) return;

            var existingTranId = poRec.getValue({fieldId: 'tranid'});


            if (scriptContext.type === scriptContext.UserEventType.EDIT) {

                if (!existingTranId) {
                    var oldTranId = scriptContext.oldRecord.getValue({ fieldId: 'tranid' }) || '';
                    var isAutoPattern = /^((PO|SC)-MM-[A-Za-z0-9]+-\d+)$/i.test(oldTranId);
                    if (isAutoPattern) {
                        log.debug('User cleared auto-numbered tranid — restoring previous value', oldTranId);
                        poRec.setValue({ fieldId: 'tranid', value: oldTranId });
                        return;
                    } else {
                        log.debug('User cleared manual tranid — will re-generate new number');
                    }
                }

                if (existingTranId && existingTranId.trim() !== '') {
                    var dupCheckManual = search.create({
                        type: 'purchaseorder',
                        filters: [
                            ['mainline', 'is', 'T'],
                            'AND',
                            ['tranid', 'is', existingTranId],
                            'AND',
                            ['internalid', 'noneof', poRec.id]
                        ],
                        columns: ['internalid']
                    }).run().getRange({start: 0, end: 1});

                    if (dupCheckManual && dupCheckManual.length > 0) {
                        throw Error('Duplicate PO Number: ' + existingTranId + ' already exists on another Purchase Order.');
                    }

                    //manual enter, skip auto-numbering
                    log.debug('Skipping auto-numbering. User provided tranid: ', existingTranId);
                    return;
                }
            }

            if (scriptContext.type === scriptContext.UserEventType.CREATE && existingTranId.trim() !== '') {
                log.debug('Skipping auto-numbering. User provided tranid on create: ', existingTranId);
                return;
            }

            //check for Regular or Subcontract PO
            var formId = parseInt(poRec.getValue({fieldId: 'customform'}), 10);
            var prefix = (formId == formRegular) ? "PO" :
                (formId == formSubcontract) ? "SC" : "";
            if (!prefix) return;

            //get BCP from PO lines
            var projectId = getBlueCollarProject(poRec);
            if (!projectId) {
                log.debug('No BlueCollar Project found');
                return;
            }

            //get Project Number BCP
            var bcProjectLookup = search.lookupFields({
                type: 'customrecord_cseg_bc_project',
                id: projectId,
                columns: ['custrecord_bc_proj_number']
            });
            var projNum = bcProjectLookup.custrecord_bc_proj_number;
            if (!projNum) return;

            //get existing tracker record for this project + prefix
            var poNumRec = getPoNumberRec(projectId, prefix);
            var recId = poNumRec.id;

            //get next avail number (fill in any gaps left by deletions or manual edits)
            var nextSeq = getNextAvailableSeq(prefix, projNum);

            // Update or create tracker record
            if (recId) {
                record.submitFields({
                    type: 'customrecord_bc_po_number',
                    id: recId,
                    values: {'custrecord_bc_ponum_last': nextSeq}
                });
            } else {
                var trackerRec = record.create({
                    type: 'customrecord_bc_po_number',
                    isDynamic: true
                });
                trackerRec.setValue('custrecord_bc_ponum_project', projectId);
                trackerRec.setValue('custrecord_bc_ponum_subsidiary', mullinsSubsidiary);
                trackerRec.setValue('custrecord_bc_ponum_type', prefix);
                trackerRec.setValue('custrecord_bc_ponum_last', nextSeq);
                trackerRec.save();
            }

            //Final transaction ID
            var poTranId = prefix + '-MM-' + projNum + '-' + nextSeq;

            var dupCheck = search.create({
                type: 'purchaseorder',
                filters: [
                    ['mainline', 'is', 'T'],
                    'AND',
                    ['tranid', 'is', poTranId]
                ],
                columns: ['internalid']
            }).run().getRange({start: 0, end: 1});

            if (dupCheck && dupCheck.length > 0) {
                throw Error('Auto-numbering failed: PO number ' + poTranId + ' already exists. Please re-save to get the next available number.');
            }

            log.debug('PO Auto-number Assigned', {
                projectId: projectId,
                prefix: prefix,
                nextSeq: nextSeq,
                tranid: poTranId
            });

            poRec.setValue({fieldId: 'tranid', value: poTranId});
            poRec.setValue({fieldId: 'custbody_bc_is_autonumbered', value: true});

        } catch (e) {
            log.debug('Error in beforeSubmit', e);
        }
    }

    function afterSubmit(scriptContext) {
        try {
            if (scriptContext.type !== scriptContext.UserEventType.DELETE &&
                scriptContext.type !== scriptContext.UserEventType.EDIT) return;

            var oldRec = scriptContext.oldRecord;
            if (!oldRec || oldRec.type !== record.Type.PURCHASE_ORDER) return;

            var oldTranid = oldRec.getValue({fieldId: 'tranid'}) || '';
            var prefix = '';
            if (oldTranid.toUpperCase().startsWith('PO-')) prefix = 'PO';
            else if (oldTranid.toUpperCase().startsWith('SC-')) prefix = 'SC';
            else return;

            //get project from first available line
            var projectId = getBlueCollarProject(oldRec);
            if (!projectId) {
                log.debug('No project found on any line; skipping rollback.');
                return;
            }

            var projNum = search.lookupFields({
                type: 'customrecord_cseg_bc_project',
                id: projectId,
                columns: ['custrecord_bc_proj_number']
            }).custrecord_bc_proj_number;
            if (!projNum) return;

            var poNumRec = getPoNumberRec(projectId, prefix);
            if (!poNumRec.id) return;

            //get sequence number from old tranid
            var parts = oldTranid.split('-');
            var oldSeq = (parts.length === 4) ? parseInt(parts[3], 10) : null;
            if (!oldSeq) return;

            //DELETE — rollback if highest number deleted
            if (scriptContext.type === scriptContext.UserEventType.DELETE) {
                var stillExists = checkIfSequenceExists(prefix, projNum, oldSeq);
                if (!stillExists) {
                    var maxSeqNow = getMaxSequence(prefix, projNum);
                    record.submitFields({
                        type: 'customrecord_bc_po_number',
                        id: poNumRec.id,
                        values: {'custrecord_bc_ponum_last': maxSeqNow}
                    });
                    log.debug('Rollback after delete', {oldTranid: oldTranid, rolledBackTo: maxSeqNow});
                }
            }

            //EDIT — manual override rollback
            if (scriptContext.type === scriptContext.UserEventType.EDIT) {
                var newTranid = scriptContext.newRecord.getValue({fieldId: 'tranid'}) || '';
                var autoPattern = new RegExp('^' + prefix + '-MM-' + projNum + '-\\d+$', 'i');

                // Only rollback if user changed to a completely non-auto number
                if (autoPattern.test(oldTranid) && !autoPattern.test(newTranid)) {
                    var maxSeqNow = getMaxSequence(prefix, projNum);
                    record.submitFields({
                        type: 'customrecord_bc_po_number',
                        id: poNumRec.id,
                        values: {'custrecord_bc_ponum_last': maxSeqNow}
                    });
                    record.submitFields({
                        type: record.Type.PURCHASE_ORDER,
                        id: scriptContext.newRecord.id,
                        values: {'custbody_bc_is_autonumbered': false}
                    });
                    log.debug('Manual override rollback', {oldTranid: oldTranid, newTranid: newTranid});
                }
            }

        } catch (e) {
            log.debug('Error in afterSubmit', e);
        }
    }

    //get BCP from the first available item or expense line
    function getBlueCollarProject(poRec) {
        try {
            var projectId = null;
            var itemCount = poRec.getLineCount({sublistId: 'item'});
            for (var i = 0; i < itemCount; i++) {
                projectId = poRec.getSublistValue({
                    sublistId: 'item',
                    fieldId: 'cseg_bc_project',
                    line: i
                });
                if (projectId) return projectId;
            }
            var expCount = poRec.getLineCount({sublistId: 'expense'});
            for (var j = 0; j < expCount; j++) {
                projectId = poRec.getSublistValue({
                    sublistId: 'expense',
                    fieldId: 'cseg_bc_project',
                    line: j
                });
                if (projectId) return projectId;
            }
            return null;
        } catch (e) {
            log.debug('Error in getBlueCollarProject', e);
        }
    }

    //get existing PO Number tracker record for a given project + prefix
    function getPoNumberRec(projectId, prefix) {
        try {
            var recId = null, lastSeq = 0;
            var customRecordSearch = search.create({
                type: 'customrecord_bc_po_number',
                filters: [
                    ['custrecord_bc_ponum_project', 'is', projectId],
                    'AND',
                    ['custrecord_bc_ponum_type', 'is', prefix]
                ],
                columns: ['internalid', 'custrecord_bc_ponum_last']
            }).run().getRange({start: 0, end: 1});

            if (customRecordSearch.length > 0) {
                recId = customRecordSearch[0].getValue('internalid');
                lastSeq = parseInt(customRecordSearch[0].getValue('custrecord_bc_ponum_last'), 10) || 0;
            }
            return {id: recId, lastSeq: lastSeq};
        } catch (e) {
            log.error('Error in getPoNumberRec', e);
        }
    }

    //search next available sequence number (fills gaps)
    function getNextAvailableSeq(prefix, projNum) {
        try {
            var expectedPrefix = prefix + '-MM-' + projNum + '-';
            var usedSeqs = [];

            // Search all existing POs that match the prefix and pattern
            var searchObj = search.create({
                type: 'purchaseorder',
                filters: [
                    ['mainline', 'is', 'T'],
                    'AND',
                    ['formulatext:REGEXP_REPLACE(UPPER({tranid}), \'\\s\', \'\')', 'startswith', expectedPrefix.toUpperCase()]
                ],
                columns: [
                    search.createColumn({
                        name: 'formulanumeric',
                        formula: "TO_NUMBER(REGEXP_SUBSTR(UPPER({tranid}), '[^-]+$', 1, 1))"
                    }),
                    search.createColumn({name: 'internalid', sort: search.Sort.DESC}) // newest first
                ]
            });

            var results = searchObj.run().getRange({start: 0, end: 1000});
            for (var i = 0; i < results.length; i++) {
                var num = parseInt(results[i].getValue(searchObj.columns[0]), 10);
                if (!isNaN(num)) usedSeqs.push(num);
            }

            usedSeqs = Array.from(new Set(usedSeqs)).sort(function (a, b) {
                return a - b;
            });

            // Start at 1 and find the first missing number
            var nextSeq = 1;
            for (var i = 0; i < usedSeqs.length; i++) {
                if (usedSeqs[i] !== nextSeq) break;
                nextSeq++;
            }

            log.debug('Next Available Seq (latest 1000 only)', {
                prefix: prefix,
                projNum: projNum,
                used: usedSeqs,
                nextSeq: nextSeq
            });
            return nextSeq;

        } catch (e) {
            log.debug('Error in getNextAvailableSeq', e);
            return 1;
        }
    }

    //get max existing sequence number for rollback reference
    function getMaxSequence(prefix, projNum) {
        try {
            var expectedPrefix = prefix + '-MM-' + projNum + '-';
            var res = search.create({
                type: 'purchaseorder',
                filters: [
                    ['mainline', 'is', 'T'],
                    'AND',
                    ['formulatext:UPPER({tranid})', 'startswith', expectedPrefix.toUpperCase()],
                    'AND',
                    ['custbody_bc_is_autonumbered', 'is', 'T']
                ],
                columns: [
                    search.createColumn({
                        name: 'formulanumeric',
                        formula: "MAX(TO_NUMBER(REGEXP_SUBSTR({tranid}, '[^-]+$', 1, 1)))"
                    })
                ]
            }).run().getRange({start: 0, end: 1});

            return res.length && res[0].getValue(res[0].columns[0]) ?
                parseInt(res[0].getValue(res[0].columns[0]), 10) : 0;
        } catch (e) {
            log.error('Error in getMaxSequence', e);
            return 0;
        }
    }

    //check if sequence number exists (prevents rollback errors)
    function checkIfSequenceExists(prefix, projNum, seq) {
        try {
            var tranid = prefix + '-MM-' + projNum + '-' + seq;
            var res = search.create({
                type: 'purchaseorder',
                filters: [['tranid', 'is', tranid], 'AND', ['mainline', 'is', 'T']],
                columns: ['internalid']
            }).run().getRange({start: 0, end: 1});
            return res.length > 0;
        } catch (e) {
            log.error('Error in checkIfSequenceExists', e);
            return false;
        }
    }

    return {
        beforeLoad: beforeLoad,
        beforeSubmit: beforeSubmit,
        afterSubmit: afterSubmit
    };

});
