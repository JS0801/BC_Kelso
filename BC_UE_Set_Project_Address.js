/**
 * @NApiVersion 2.1
 * @NScriptType UserEventScript
 */
define(['N/log', 'N/search'], function (log, search) {

    function beforeSubmit(context) {
        try {
            var rec = context.newRecord;
            var subsidiary = rec.getValue({fieldId: 'subsidiary'});

            if (subsidiary != 13 && subsidiary != 40) return; //mullins

            var projValue = rec.getValue({fieldId: 'custbody_bc_proj_copy'}) || null;

            if (!projValue) {
                var foundProject = null;
                var itemCount = rec.getLineCount({sublistId: 'item'});
                for (var i = 0; i < itemCount; i++) {
                    var project = rec.getSublistValue({
                        sublistId: 'item',
                        fieldId: 'cseg_bc_project',
                        line: i
                    });
                    if (project) {
                        foundProject = project;
                        break;
                    }
                }

                if (!foundProject) {
                    var expCount = rec.getLineCount({sublistId: 'expense'});
                    for (var j = 0; j < expCount; j++) {
                        var projectExp = rec.getSublistValue({
                            sublistId: 'expense',
                            fieldId: 'cseg_bc_project',
                            line: j
                        });
                        if (projectExp) {
                            foundProject = projectExp;
                            break;
                        }
                    }
                }

                if (foundProject) {
                    projValue = foundProject;
                    rec.setValue({
                        fieldId: 'custbody_bc_proj_copy',
                        value: foundProject
                    });
                    log.debug('BC Project', foundProject);
                } else {
                    log.debug('No project found in sublists');
                }
            }

            var currentAddress = rec.getValue({fieldId: 'custbody_bc_project_address'});
            if (!currentAddress && projValue) {
                var addressSearch = search.create({
                    type: 'customrecord_bc_project_address',
                    filters: [
                        ['custrecord_bc_address_project.internalid', 'anyof', Number(projValue)],
                        'AND',
                        ['custrecord_bc_address_def_ship', 'is', 'T']
                    ],
                    columns: ['internalid']
                });

                var result = addressSearch.run().getRange({start: 0, end: 1});
                if (result && result.length > 0) {
                    var addressId = result[0].getValue({name: 'internalid'});
                    rec.setValue({
                        fieldId: 'custbody_bc_project_address',
                        value: addressId
                    });
                    log.debug('Default shipping address set', addressId);
                } else {
                    log.debug('No default shipping address found for project', projValue);
                }
            } else if (currentAddress && !projValue) {
                rec.setValue({fieldId: 'custbody_bc_project_address', value: ''});
                log.debug('Cleared address because no project found');
            } else {
                log.debug('Skipping address search — already has value');
            }

        } catch (e) {
            log.debug('Error in beforeSubmit', e);
        }
    }

    return {beforeSubmit: beforeSubmit};
});
