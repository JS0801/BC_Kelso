/**
 * @NApiVersion 2.1
 * @NScriptType Suitelet
 */

define(['N/render', 'N/search', 'N/record', 'N/file'],

    function (render, search, record, file) {

        // Subsidiary that uses the custom FreeMarker template (NTD Mechanical)
        var CUSTOM_TEMPLATE_SUBSIDIARY_ID = '40';
        // File Cabinet path (or internal id) of bc_subc_po_co_template.xml
        var CUSTOM_TEMPLATE_FILE = 'SuiteScripts/NTD XML FILES/NTD_Subc_PO_Change_Order.xml';
        // Purchase Order print: one page per SCR linked to the PO; signature block and
        // disclaimer are dropped when the PO is a regular PO (custbodyntd_regular_po = T)
        var PO_TEMPLATE_FILE = 'SuiteScripts/NTD XML FILES/NTD_PO_Change_Order.xml';

        var MONTHS = ['January', 'February', 'March', 'April', 'May', 'June',
            'July', 'August', 'September', 'October', 'November', 'December'];

        function onRequest(context) {
            try {
                var response = context.response;
                var recId = context.request.parameters.recid;
                log.debug('recId', recId);

                if (context.request.parameters.rectype === 'po') {
                    printPurchaseOrder(response, recId);
                    return;
                }

                var objRecord = record.load({
                    type: 'customrecord_bc_sub_change_req',
                    id: recId,
                    isDynamic: true
                });
                log.debug('objRecord', objRecord)

                var subsidiaryId = getProjectSubsidiaryId(objRecord);
                log.debug('Subsidiary id (template selection)', subsidiaryId);

                var renderer = render.create();

                if (String(subsidiaryId) === CUSTOM_TEMPLATE_SUBSIDIARY_ID) {
                    // ---------- Custom FreeMarker template ----------
                    renderer.templateContent = file.load({ id: CUSTOM_TEMPLATE_FILE }).getContents();
                    renderer.addCustomDataSource({
                        format: render.DataSource.OBJECT,
                        alias: 'importData',
                        data: buildImportData(objRecord, subsidiaryId)
                    });
                } else {
                    // ---------- Original template ----------
                    renderer.templateContent = createXmlStr(objRecord);
                }

                var newfile = renderer.renderAsPdf();
                newfile.name = 'Subcontract CO.pdf';
                response.writeFile(newfile, true);
            } catch (error) {
                log.error('error', error)
            }
        }

        /**
         * Purchase Order (subsidiary 40 only, see the UE): prints every Subcontract Change
         * Request linked to the PO, one page each, with the NTD template.
         * custbodyntd_regular_po = F -> original version (disclaimer + signature block)
         * custbodyntd_regular_po = T -> same PDF without the disclaimer and signature block
         */
        function printPurchaseOrder(response, poId) {
            var po = search.lookupFields({
                type: search.Type.PURCHASE_ORDER,
                id: poId,
                columns: ['subsidiary', 'custbodyntd_regular_po']
            });
            var subsidiaryId = (po.subsidiary && po.subsidiary[0]) ? po.subsidiary[0].value : '';
            var isRegularPo = po.custbodyntd_regular_po === true || po.custbodyntd_regular_po === 'T';

            var pages = [];
            getScrIdsForPo(poId).forEach(function (scrId) {
                var scrRec = record.load({ type: 'customrecord_bc_sub_change_req', id: scrId, isDynamic: true });
                pages.push(buildImportData(scrRec, subsidiaryId));
            });
            log.debug('PO ' + poId, { scrCount: pages.length, isRegularPo: isRegularPo });

            if (!pages.length) {
                response.write('No Subcontract Change Requests are linked to this Purchase Order.');
                return;
            }

            var renderer = render.create();
            renderer.templateContent = file.load({ id: PO_TEMPLATE_FILE }).getContents();
            renderer.addCustomDataSource({
                format: render.DataSource.OBJECT,
                alias: 'importData',
                // String flag: NetSuite's FreeMarker doesn't reliably keep JS booleans
                data: { pages: pages, showSignatures: isRegularPo ? 'F' : 'T' }
            });

            var pdf = renderer.renderAsPdf();
            pdf.name = 'Subcontract CO.pdf';
            response.writeFile(pdf, true);
        }

        function getScrIdsForPo(poId) {
            var ids = [];
            search.create({
                type: 'customrecord_bc_sub_change_req',
                filters: [
                    ['custrecord_bc_sub_cr_related_subcontract', 'anyof', poId],
                    'AND',
                    ['isinactive', 'is', 'F']
                ],
                columns: [search.createColumn({ name: 'internalid', sort: search.Sort.ASC })]
            }).run().each(function (r) {
                ids.push(r.id);
                return true;
            });
            return ids;
        }

        /**
         * Subsidiary of the SCR's BlueCollar Project.
         */
        function getProjectSubsidiaryId(txnObj) {
            var jobId = txnObj.getValue({fieldId: 'custrecord_bc_sub_cr_blue_collar_project'});
            if (!jobId) return '';
            var result = search.lookupFields({
                type: 'customrecord_cseg_bc_project',
                id: jobId,
                columns: ['custrecord_bc_proj_subsidiary']
            });
            if (result
                && result.custrecord_bc_proj_subsidiary
                && result.custrecord_bc_proj_subsidiary[0]
                && result.custrecord_bc_proj_subsidiary[0].value) {
                return result.custrecord_bc_proj_subsidiary[0].value;
            }
            return '';
        }

        /**
         * Builds the "importData" object for bc_subc_po_co_template.xml.
         * Values are passed RAW (unescaped) - the template escapes with ?html.
         */
        function buildImportData(txnObj, subsidiaryId) {
            var data = {
                subAddr1: '', subAddr2: '', subCity: '', subState: '', subZip: '', subPhone: '',
                projectNumber: '', projectName: '',
                coNumber: '', coName: '', coDate: '', coDateLong: '', coStatus: '',
                vendorName: '', vendorAddr1: '', vendorAddr2: '', vendorCity: '', vendorState: '', vendorZip: '',
                contractNo: '',
                poWriter: '',
                shipToAddress: '',
                poOriginalAmount: 0,
                poCurrentAmount: 0,
                lines: []
            };

            // ---- Subsidiary > Addresses > Address ----
            try {
                var subRec = record.load({ type: record.Type.SUBSIDIARY, id: subsidiaryId });
                var addr = subRec.getSubrecord({ fieldId: 'mainaddress' });
                if (addr) {
                    data.subAddr1 = addr.getValue({ fieldId: 'addr1' }) || '';
                    data.subAddr2 = addr.getValue({ fieldId: 'addr2' }) || '';
                    data.subCity  = addr.getValue({ fieldId: 'city' }) || '';
                    data.subState = addr.getValue({ fieldId: 'state' }) || '';
                    data.subZip   = addr.getValue({ fieldId: 'zip' }) || '';
                    data.subPhone = addr.getValue({ fieldId: 'addrphone' }) || '';
                }
            } catch (e) {
                log.error('buildImportData - subsidiary', e);
            }

            // ---- BC Project > Project Number / Name, Contract / SOV ----
            var jobId = txnObj.getValue({ fieldId: 'custrecord_bc_sub_cr_blue_collar_project' });
            if (jobId) {
                try {
                    var proj = search.lookupFields({
                        type: 'customrecord_cseg_bc_project',
                        id: jobId,
                        columns: ['custrecord_bc_proj_number', 'name', 'custrecord_bc_proj_contract']
                    });
                    data.projectNumber = proj.custrecord_bc_proj_number || '';
                    data.projectName = proj.name || '';

                    var contractId = (proj.custrecord_bc_proj_contract && proj.custrecord_bc_proj_contract[0])
                        ? proj.custrecord_bc_proj_contract[0].value : '';
                    if (contractId) {
                        var so = search.lookupFields({
                            type: search.Type.SALES_ORDER,
                            id: contractId,
                            columns: ['tranid']
                        });
                        data.contractNo = so.tranid || '';
                    }
                } catch (e) {
                    log.error('buildImportData - project', e);
                }
            }

            // ---- SCR header ----
            data.coName = txnObj.getValue({ fieldId: 'name' }) || '';
            data.coStatus = txnObj.getText({ fieldId: 'custrecord_bc_sub_cr_status' }) || '';
            data.coNumber = txnObj.getValue({ fieldId: 'custrecord_subcontract_change_req_number' }) || '';
            var changeRequestId = txnObj.getValue({ fieldId: 'custrecord_bc_sub_cr_related_change_req' });
            if (!data.coNumber && changeRequestId) {
                var crLookup = search.lookupFields({
                    type: 'customrecord_bc_change_req',
                    id: changeRequestId,
                    columns: ['custrecord_bc_change_order_number']
                });
                data.coNumber = crLookup.custrecord_bc_change_order_number || '';
            }

            var rawDate = txnObj.getValue({ fieldId: 'custrecord_bc_sub_cr_date' });
            if (rawDate) {
                var d = new Date(rawDate);
                data.coDate = (d.getMonth() + 1) + '/' + d.getDate() + '/' + d.getFullYear();
                data.coDateLong = MONTHS[d.getMonth()] + ' ' + d.getDate() + ', ' + d.getFullYear();
            }

            // ---- Vendor (name + address: street, city, state, zip only) ----
            var vendorId = txnObj.getValue({ fieldId: 'custrecord_bc_sub_cr_vendor' });
            if (vendorId) {
                try {
                    var v = search.lookupFields({
                        type: search.Type.VENDOR,
                        id: vendorId,
                        columns: ['companyname', 'entityid', 'billaddress1', 'billaddress2',
                            'billcity', 'billstate', 'billzipcode']
                    });
                    data.vendorName  = v.companyname || v.entityid || txnObj.getText({ fieldId: 'custrecord_bc_sub_cr_vendor' }) || '';
                    data.vendorAddr1 = v.billaddress1 || '';
                    data.vendorAddr2 = v.billaddress2 || '';
                    data.vendorCity  = v.billcity || '';
                    data.vendorState = (v.billstate && v.billstate[0]) ? (v.billstate[0].value || v.billstate[0].text) : '';
                    data.vendorZip   = v.billzipcode || '';
                } catch (e) {
                    log.error('buildImportData - vendor', e);
                }
            }

            // ---- Subcontract PO > Original Amount / Amount ----
            var relatedPo = txnObj.getValue({ fieldId: 'custrecord_bc_sub_cr_related_subcontract' });
            data.poOriginalAmount = Number(getOriginalSubcontractSum(txnObj.id) || 0);
            if (relatedPo) {
                try {
                    var po = search.lookupFields({
                        type: search.Type.PURCHASE_ORDER,
                        id: relatedPo,
                        columns: ['total', 'shipaddress']
                    });
                    data.poCurrentAmount = Math.abs(Number(po.total || 0));
                    data.shipToAddress = String(po.shipaddress || '')
                        .split(/\r?\n/)
                        .map(function (line) { return line.trim(); })
                        .filter(Boolean)
                        .join('\n');
                } catch (e) {
                    log.error('buildImportData - PO', e);
                }
            }

            // ---- Lines: Inc/Dec Units, Description, Proposed Changes ----
            var lines = getSubcontractChangeReqLines(txnObj.id) || [];
            data.lines = lines.map(function (ln) {
                return {
                    quantity: Number(ln.quantity || 0),
                    description: ln.description || '',
                    amount: Number(ln.amount || 0)
                };
            });

            log.debug('importData', data);
            return data;
        }

        // =====================================================================
        // ORIGINAL TEMPLATE (unchanged) - used for every subsidiary except 40
        // =====================================================================
        function createXmlStr(txnObj) {

            var jobName = '';
            var subcontractCo = '';
            var coDate = '';
            var vendorAddress = '';
            var subsidiaryAddress = '';
            var subsidiaryName = '';

            var jobName = txnObj.getText({fieldId: 'custrecord_bc_sub_cr_blue_collar_project'});
            var jobId = txnObj.getValue({fieldId: 'custrecord_bc_sub_cr_blue_collar_project'});
            var subsidiaryId;
            var logoUrl = ''; // make available later

            if (jobId) {
                var result = search.lookupFields({
                    type: 'customrecord_cseg_bc_project',
                    id: jobId,
                    columns: ['custrecord_bc_proj_subsidiary']
                });

                if (result 
                    && result.custrecord_bc_proj_subsidiary 
                    && result.custrecord_bc_proj_subsidiary[0] 
                    && result.custrecord_bc_proj_subsidiary[0].value) {
                    subsidiaryId = result.custrecord_bc_proj_subsidiary[0].value;
                }
            }
            log.debug('Subsidiary id', subsidiaryId);

            if (subsidiaryId) {
                subsidiaryAddress = getSubsidiaryAddress(subsidiaryId)
                var subLookup = search.lookupFields({
                    type: search.Type.SUBSIDIARY,
                    id: subsidiaryId,
                    columns: ['legalname']
                })
                subsidiaryName = subLookup.legalname;
                var subRec = record.load({
                    type: "subsidiary",
                    id: subsidiaryId
                });
                var logoFileId = subRec.getValue({
                    fieldId: 'logo' 
                });

                if (logoFileId) {
                    var logoFile = file.load({
                        id: logoFileId
                    });
                    logoUrl = logoFile.url;
                }
            }

            // Pull the number directly from the SCR record
            subcontractCo = txnObj.getValue({
                fieldId: 'custrecord_subcontract_change_req_number'
            }) || '';

            // Pull the date directly from the SCR record and format it
            var rawDate = txnObj.getValue({
                fieldId: 'custrecord_bc_sub_cr_date'
            });
            
            if (rawDate) {
                // Parse the date and format as MM/DD/YYYY
                var dateObj = new Date(rawDate);
                var month = String(dateObj.getMonth() + 1).padStart(2, '0');
                var day = String(dateObj.getDate()).padStart(2, '0');
                var year = dateObj.getFullYear();
                coDate = month + '/' + day + '/' + year;
            } else {
                coDate = '';
            }

            // Keep fallback logic for subcontract CO number if needed
            var changeRequestId = txnObj.getValue({fieldId: 'custrecord_bc_sub_cr_related_change_req'})
            if (changeRequestId && !subcontractCo) {
                var changeRequestLookup = search.lookupFields({
                    type: 'customrecord_bc_change_req',
                    id: changeRequestId,
                    columns: ['custrecord_bc_change_order_number']
                });

                if (changeRequestLookup && changeRequestLookup.custrecord_bc_change_order_number) {
                    subcontractCo = changeRequestLookup.custrecord_bc_change_order_number;
                }
            }

            var vendorId = txnObj.getValue({fieldId: 'custrecord_bc_sub_cr_vendor'})
            if (vendorId) {
                vendorAddress = getBillingAddress(vendorId)
            }

            var relatedPo = txnObj.getValue({fieldId: 'custrecord_bc_sub_cr_related_subcontract'})
            var subcontractNo = '';
            if (relatedPo) {
                var poLookup = search.lookupFields({
                    type: search.Type.PURCHASE_ORDER,
                    id: relatedPo,
                    columns: ['tranid']
                });
                if (poLookup && poLookup.tranid) {
                    subcontractNo = poLookup.tranid;
                }
            }
            var originalSubcontractSum = getOriginalSubcontractSum(txnObj.id)
            var netChangePreviousCo = getNetChangePreviousCo(relatedPo, txnObj.id)

            //START PDF GENERATION
            var xmlStr = '<?xml version="1.0"?><!DOCTYPE pdf PUBLIC "-//big.faceless.org//report" "report-1.1.dtd">';
            xmlStr += '<pdf>';
            xmlStr += '<head>';
            xmlStr += '<macrolist>';

            // macro header
            xmlStr += '<macro id="nlheader">';
            xmlStr += '<table class="header" style="width: 100%;">';
            if (subsidiaryId.length != 0) {
                var height = '15%';
                var width = '15%';
                if (subsidiaryId == 15){
                    var height = '50px';
                    var width = '50px';
                }
                xmlStr += '<tr height="50px">';
                xmlStr += '<td align="right" colspan="10"><img src="'+escapeXml(logoUrl)+'" style="height:'+height+'; width: '+width+';"/></td>';
                xmlStr += '</tr>';
            }

            xmlStr += '<tr>';
            xmlStr += '<td align="center" colspan="10" margin-top="-25px"><span style="font-size: 12pt"><b>Change Order</b></span></td>';
            xmlStr += '</tr>';

            xmlStr += '<tr>';
            xmlStr += '<td align="left" colspan="5" rowspan="4">' + subsidiaryAddress + '</td>';
            xmlStr += '</tr>';
            xmlStr += '</table>';
            xmlStr += '</macro>';

            // macro footer
            xmlStr += '<macro id="nlfooter">';
            xmlStr += '<table class="footer" style="width: 100%; border-top: 1px"><tr>';
            xmlStr += '<td align="left" colspan="5"><b>Authorized by Contractor:</b></td>';
            xmlStr += '<td align="left" colspan="5"><b>Accepted By Subcontractor:</b></td>';
            xmlStr += '</tr>';
            xmlStr += '<tr>';
            xmlStr += '<td align="left" colspan="5" margin-left="10px">' + escapeXml(subsidiaryName)  + ' <br/>  ' +  subsidiaryAddress + '</td>';
            xmlStr += '<td align="left" colspan="5" margin-left="10px">' + vendorAddress + '</td>';
            xmlStr += '</tr>';
            xmlStr += '<tr>';
            xmlStr += '<td align="left" colspan="5">&nbsp;</td>';
            xmlStr += '<td align="left" colspan="5">&nbsp;</td>';
            xmlStr += '</tr>';
            xmlStr += '<tr>';
            xmlStr += '<td align="left" colspan="5" margin-left="10px"><b>By: ___________________________</b></td>';
            xmlStr += '<td align="left" colspan="5" margin-left="10px"><b>By: ___________________________</b></td>';
            xmlStr += '</tr>';
            xmlStr += '<tr>';
            xmlStr += '<td align="left" colspan="5" margin-left="10px"><b>Date: __________________________</b></td>';
            xmlStr += '<td align="left" colspan="5" margin-left="10px"><b>Date: __________________________</b></td>';
            xmlStr += '</tr>';
            xmlStr += '</table>';
            xmlStr += '</macro>'
            xmlStr += '</macrolist>';

            xmlStr += '<style type="text/css">* {' +
                '<#if .locale == "zh_CN">' +
                'font-family: NotoSans, NotoSansCJKsc, sans-serif;' +
                '<#elseif .locale == "zh_TW">' +
                'font-family: NotoSans, NotoSansCJKtc, sans-serif;' +
                '<#elseif .locale == "ja_JP">' +
                'font-family: NotoSans, NotoSansCJKjp, sans-serif;' +
                '<#elseif .locale == "ko_KR">' +
                'font-family: NotoSans, NotoSansCJKkr, sans-serif;' +
                '<#elseif .locale == "th_TH">' +
                'font-family: NotoSans, NotoSansThai, sans-serif;' +
                '<#else>' +
                'font-family: NotoSans, sans-serif;' +
                '</#if>' +
                'letter-spacing: -0.25px' +
                '}';

            xmlStr += 'table { font-size: 8.5pt; table-layout: fixed; }';
            xmlStr += 'th { font-weight: bold; font-size: 8pt; vertical-align: middle; padding: 5px 6px 3px; background-color: #e3e3e3; color: #333333; }';
            xmlStr += 'td { padding: 2px 3px; }';
            xmlStr += 'td p { align:left }';
            xmlStr += 'table.header td { padding: 0; font-size: 8.5pt; }';
            xmlStr += 'table.footer td { padding: 2pt; font-size: 8.5pt; }';
            xmlStr += 'table.itemtable th { padding-bottom: 5px; padding-top: 5px; }';
            xmlStr += 'table.itemtable td { padding-bottom: 2px; }';
            xmlStr += '</style>';
            xmlStr += '</head>';

            xmlStr += '<body header="nlheader" header-height="10%" footer="nlfooter" footer-height="14%" padding="0.4in 0.4in 0.3in 0.4in" size="Letter">';
            xmlStr += '<table style="width: 100%;">';
            xmlStr += '<tr border-top="1px">';
            xmlStr += '<td colspan="2" align="left"><b>Job:</b></td>';
            xmlStr += '<td colspan="6" align="left">' + escapeXml(jobName) + '</td>';
            xmlStr += '<td colspan="2" align="left"><b>Subcontract #:</b></td>';
            xmlStr += '<td colspan="4" align="left">' + escapeXml(subcontractNo) + '</td>';
            xmlStr += '</tr>';
            xmlStr += '<tr>';
            xmlStr += '<td colspan="2" align="left"></td>';
            xmlStr += '<td colspan="6" align="left"></td>';
            xmlStr += '<td colspan="2" align="left"><b>Subcontract C.O:</b></td>';
            xmlStr += '<td colspan="4" align="left">' + escapeXml(subcontractCo) + '</td>';
            xmlStr += '</tr>';
            xmlStr += '<tr>';
            xmlStr += '<td colspan="2" align="left"></td>';
            xmlStr += '<td colspan="6" align="left"></td>';
            xmlStr += '<td colspan="2" align="left"><b>CO Date:</b></td>';
            xmlStr += '<td colspan="4" align="left">' + escapeXml(coDate) + '</td>';
            xmlStr += '</tr>';
            xmlStr += '<tr>';
            xmlStr += '<td colspan="2" align="left"><b>To Subcontractor:</b></td>';
            xmlStr += '<td colspan="6" align="left">' + vendorAddress + '</td>';
            xmlStr += '<td colspan="2" align="left"><b>CO Page:</b></td>';
            xmlStr += '<td colspan="4" align="left"><pagenumber></pagenumber></td>';
            xmlStr += '</tr>';
            xmlStr += '</table>';

            xmlStr += '<table style="width: 100%; margin-top: 20px">';
            xmlStr += '<tr border-top="1px">';
            xmlStr += '<td colspan="14" align="left">You are directed to make the following changes in this subcontract:</td>';
            xmlStr += '</tr>';
            xmlStr += '</table>';

            //Items Table
            xmlStr += '<table class="itemtable" style="width: 100%; margin-top: 10px">';
            xmlStr += '<tr>';
            xmlStr += '<td colspan="2" align="left"><b>SL</b></td>';
            xmlStr += '<td colspan="2" align="left"><b></b></td>';
            xmlStr += '<td colspan="3" align="left"><b>Contract</b></td>';
            xmlStr += '<td colspan="2" align="left"><b></b></td>';
            xmlStr += '<td colspan="6" align="left"><b></b></td>';
            xmlStr += '<td colspan="2" align="left"><b>Change in</b></td>';
            xmlStr += '<td colspan="3" align="left"><b></b></td>';
            xmlStr += '<td colspan="2" align="right"><b></b></td>';
            xmlStr += '<td colspan="3" align="right"><b>Change in</b></td>';
            xmlStr += '</tr>';

            xmlStr += '<tr border-bottom="1.5px">';
            xmlStr += '<td colspan="2" align="left"><b>Item</b></td>';
            xmlStr += '<td colspan="2" align="left"><b>ACO</b></td>';
            xmlStr += '<td colspan="3" align="left"><b>Item</b></td>';
            xmlStr += '<td colspan="2" align="left"><b>Phase</b></td>';
            xmlStr += '<td colspan="6" align="left"><b>Description</b></td>';
            xmlStr += '<td colspan="2" align="left"><b>Units</b></td>';
            xmlStr += '<td colspan="3" align="left"><b>UM</b></td>';
            xmlStr += '<td colspan="2" align="right"><b>Unit Cost</b></td>';
            xmlStr += '<td colspan="3" align="right"><b>Amount</b></td>';
            xmlStr += '</tr>';

            var lines = getSubcontractChangeReqLines(txnObj.id)
            var totalSubcontractAmount = 0;

            for (var x = 0; x < lines.length; x++) {
                var line = lines[x].line;
                var description = lines[x].description;
                var quantity = lines[x].quantity;
                var uom = lines[x].uom;
                var rate = lines[x].rate;
                var amount = lines[x].amount;

                totalSubcontractAmount += amount;

                xmlStr += '<tr>';
                xmlStr += '<td colspan="2" align="left">' + escapeXml(String(line)) + '</td>';
                xmlStr += '<td colspan="2" align="left"> </td>';
                xmlStr += '<td colspan="3" align="left">' + escapeXml(String(line)) + '</td>';
                xmlStr += '<td colspan="2" align="left"> </td>';
                xmlStr += '<td colspan="6" align="left">' + escapeXml(description) + '</td>';
                xmlStr += '<td colspan="2" align="left">' + escapeXml(String(quantity)) + '</td>';
                xmlStr += '<td colspan="3" align="left">' + escapeXml(String(uom)) + ' </td>';
                xmlStr += '<td colspan="2" align="right">' + numberWithCommas2(rate) + '</td>';
                xmlStr += '<td colspan="3" align="right">' + numberWithCommas2(amount) + ' </td>';
                xmlStr += '</tr>';

            }
            xmlStr += '</table>';

            xmlStr += '<table class="itemtable" style="width: 100%; margin-top: 200px">';
            xmlStr += '<tr border-bottom="1px">';
            xmlStr += '<td colspan="23" align="right"><b>Total for Subcontract Change Order ' + escapeXml(subcontractCo) + ':</b></td>';
            xmlStr += '<td colspan="4" align="right">' + numberWithCommas2(totalSubcontractAmount) + ' </td>';
            xmlStr += '</tr>';
            xmlStr += '<tr>';
            xmlStr += '<td colspan="27" align="left">Not valid until signed by both the Subcontractor and Contractor. Signature of the Subcontractor indicates the Subcontractor\'s agreement herewith, including any adjustment in the Subcontract Sum or Time.<br/><br/></td>';
            xmlStr += '</tr>';
            xmlStr += '<tr border-top="1px">';
            xmlStr += '<td colspan="23" align="left"><b>The original Subcontract Sum was . . . . . . . . . . . . . . . . . . . . . . . . . . . . . . . . . . . . . . . . . . . . . . . . . . . . . . . . . . . . . . . . . . . </b></td>';
            xmlStr += '<td colspan="4" align="right">' + numberWithCommas2(originalSubcontractSum) + ' </td>';
            xmlStr += '</tr>';
            xmlStr += '<tr>';
            xmlStr += '<td colspan="23" align="left"><b>The net change by previously authorized Change Orders was . . . . . . . . . . . . . . . . . . . . . . . . . . . . . . . . . . . . . . . . .</b></td>';
            xmlStr += '<td colspan="4" align="right">' + numberWithCommas2(netChangePreviousCo) + ' </td>';
            xmlStr += '</tr>';
            xmlStr += '<tr>';
            xmlStr += '<td colspan="23" align="left"><b>The Subcontract Sum prior to this Change Order was . . . . . . . . . . . . . . . . . . . . . . . . . . . . . . . . . . . . . . . . . . . . . . . . .</b></td>';
            xmlStr += '<td colspan="4" align="right">' + numberWithCommas2(Number(originalSubcontractSum) + Number(netChangePreviousCo)) + ' </td>';
            xmlStr += '</tr>';
            xmlStr += '<tr>';
            xmlStr += '<td colspan="23" align="left"><b>The Subcontract Sum will be increased by this Change Order . . . . . . . . . . . . . . . . . . . . . . . . . . . . . . . . . . . . . . . . .</b></td>';
            xmlStr += '<td colspan="4" align="right">' + numberWithCommas2(totalSubcontractAmount) + ' </td>';
            xmlStr += '</tr>';
            xmlStr += '<tr>';
            xmlStr += '<td colspan="23" align="left"><b>The new Subcontract Sum will be . . . . . . . . . . . . . . . . . . . . . . . . . . . . . . . . . . . . . . . . . . . . . . . . . . . . . . . . . . . . . . . . . . . .</b></td>';
            xmlStr += '<td colspan="4" align="right">' + numberWithCommas2(Number(originalSubcontractSum) + Number(totalSubcontractAmount) +  Number(netChangePreviousCo)) +' </td>';
            xmlStr += '</tr>';
            xmlStr += '</table>';

            xmlStr += '</body>';
            xmlStr += '</pdf>';

            return xmlStr;
        }

        function isEmpty(stValue) {
            return ((stValue === '' || stValue === null || stValue === undefined) || (stValue.constructor === Array && stValue.length === 0) || (stValue.constructor === Object && (function (
                v) {
                for (var k in v)
                    return false;
                return true;
            })(stValue)));
        }

        function getBillingAddress(vendorId) {
            try {
                var formattedAddress;
                var vendorFields = search.lookupFields({
                    type: search.Type.VENDOR,
                    id: vendorId,
                    columns: ['billaddressee', 'billaddress1', 'billaddress2', 'billcity', 'billstate', 'billzipcode', 'billcountry']
                });

                var cityZipParts = [];
                if (vendorFields.billcity && vendorFields.billcity.trim()) {
                    cityZipParts.push(escapeXml(vendorFields.billcity.trim()));
                }

                if (vendorFields.billstate && vendorFields.billstate.length && vendorFields.billstate[0].text) {
                    cityZipParts.push(escapeXml(vendorFields.billstate[0].text.trim()));
                }

                if (vendorFields.billzipcode && vendorFields.billzipcode.trim()) {
                    cityZipParts.push(escapeXml(vendorFields.billzipcode.trim()));
                }

                var cityZip = cityZipParts.join(' ');
                
                var countryText = ''
                if (vendorFields.billcountry[0] && vendorFields.billcountry[0].text) {
                    countryText = escapeXml(vendorFields.billcountry[0].text);
                }

                var addressParts = [];
                if (vendorFields.billaddressee) {
                    addressParts.push(escapeXml(vendorFields.billaddressee));
                }
                if (vendorFields.billaddress1) {
                    addressParts.push(escapeXml(vendorFields.billaddress1));
                }
                if (vendorFields.billaddress2) {
                    addressParts.push(escapeXml(vendorFields.billaddress2));
                }
                if (cityZip) {
                    addressParts.push(cityZip);
                }
                if (countryText) {
                    addressParts.push(countryText);
                }
                log.debug('addressParts', addressParts);
                if (!isEmpty(addressParts)) {
                    formattedAddress = addressParts.join('<br/>');
                }
            } catch (e) {
                log.debug('Error in getting address', e.message)
            }
            return formattedAddress;
        }

        function getSubsidiaryAddress(subsidiaryId) {
            try {
                var formattedAddress = '';
                var addressee = '';

                var subsidiaryRec = record.load({
                    type: record.Type.SUBSIDIARY,
                    id: subsidiaryId
                });

                var addressSubrecord = subsidiaryRec.getSubrecord({fieldId: 'mainaddress'});

                var addressParts = [];

                if (addressSubrecord) {
                    addressee = addressSubrecord.getValue({fieldId: 'addressee'});
                    var address1 = addressSubrecord.getValue({fieldId: 'addr1'});
                    var address2 = addressSubrecord.getValue({fieldId: 'addr2'});
                    var city = addressSubrecord.getValue({fieldId: 'city'});
                    var zip = addressSubrecord.getValue({fieldId: 'zip'});
                    var state = addressSubrecord.getValue({fieldId: 'state'});

                    if (addressee && addressee.trim()) addressParts.push(escapeXml(addressee.trim()));
                    if (address1 && address1.trim()) addressParts.push(escapeXml(address1.trim()));
                    if (address2 && address2.trim()) addressParts.push(escapeXml(address2.trim()));

                    var cityZip = '';
                    if (city && city.trim()) cityZip += escapeXml(city.trim());
                    if (state && state.trim()) cityZip += (cityZip ? ' ' : '') + escapeXml(state.trim());
                    if (zip && zip.trim()) cityZip += (cityZip ? ' ' : '') + escapeXml(zip.trim());

                    if (cityZip) addressParts.push(cityZip);

                    formattedAddress = addressParts.join('<br/>');
                    log.debug('Subsidiary addreess', addressParts)
                }

                return formattedAddress;

            } catch (e) {
                log.debug('Error in getSubsidiaryAddress', e.message);
                return '';
            }
        }

        function numberWithCommas2(num) {
            if (parseFloat(num) < 0) {
                return '(' + (num.toString().replace(/\B(?=(\d{3})+(?!\d))/g, ",")).replace("-", "") + ')';
            } else {
                return parseFloat(num).toFixed(2).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ",");
            }
        }

        function numberWithCommas(num) {
            if (parseFloat(num) < 0) {
                return '(' + (num.toString().replace(/\B(?=(\d{3})+(?!\d))/g, ",")).replace("-", "") + ')';
            } else {
                return parseFloat(num).toFixed(0).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ",");
            }
        }

        function getSubcontractChangeReqLines(recId) {
            try {
                // First, get the description from the header record
                var headerLookup = search.lookupFields({
                    type: 'customrecord_bc_sub_change_req',
                    id: recId,
                    columns: ['custrecord_bc_sub_cr_description']
                });
                
                var headerDescription = headerLookup.custrecord_bc_sub_cr_description || '';
                
                //Get Subcontract Change Req Lines
                var searchObj = search.create({
                    type: "customrecord_bc_sub_change_req_line",
                    filters:
                        [
                            ["custrecord_bc_sub_cr_line_change_request.internalid", "anyof", recId],
                            "AND",
                            ["custrecord_bc_sub_cr_line_quantity", "notequalto", "0"],
                            "AND",
                            ["custrecord_bc_sub_cr_line_quantity", "isnotempty", ""]
                        ],
                    columns:
                        [
                            search.createColumn({
                                name: "custrecord_bc_sub_cr_line_change_request",
                                label: "Subcontract Change Request"
                            }),
                            search.createColumn({name: "custrecord_bc_sub_cr_line_line_number", label: "Line #"}),
                            search.createColumn({name: "custrecord_bc_sub_cr_line_item", label: "Item"}),
                            search.createColumn({name: "custrecord_bc_sub_cr_line_quantity", label: "Quantity"}),
                            search.createColumn({name: "custrecord_bc_sub_cr_line_uom", label: "UOM"}),
                            search.createColumn({name: "custrecord_bc_sub_cr_line_rate", label: "Rate"}),
                            search.createColumn({name: "custrecord_bc_sub_cr_line_amount", label: "Amount"}),
                            search.createColumn({name: "custrecord_bc_sub_cr_line_subcontract", label: "Subcontract"})
                        ]
                });
                var results = searchObj.run().getRange({start: 0, end: 1000});
                var data = [];
                
                for (var i = 0; i < results.length; i++) {
                    var r = results[i];
                    var poId  = r.getValue({ name: "custrecord_bc_sub_cr_line_subcontract" });
                    var line  = r.getValue({ name: "custrecord_bc_sub_cr_line_line_number" });
                    var itemId = r.getValue({ name: "custrecord_bc_sub_cr_line_item" });

                    data.push({
                        line: line,
                        item: r.getText({ name: "custrecord_bc_sub_cr_line_item" }),
                        itemId: itemId,
                        description: headerDescription, // Use header description instead
                        quantity: parseFloat(r.getValue({ name: "custrecord_bc_sub_cr_line_quantity" }) || 0),
                        uom: r.getText({ name: "custrecord_bc_sub_cr_line_uom" }),
                        rate: parseFloat(r.getValue({ name: "custrecord_bc_sub_cr_line_rate" }) || 0),
                        amount: parseFloat(r.getValue({ name: "custrecord_bc_sub_cr_line_amount" }) || 0),
                        po: poId
                    });
                }
                
                log.debug('data', data)
                return data;

            } catch (e) {
                log.debug('Error in Subcontract Lines', e)
            }
        }

        function buildPoLineMemoMap(poIds) {
            var map = {};
            return map;
        }

        function getOriginalSubcontractSum(recId) {
            try {
                var originalSum = 0;
                var searchObj = search.create({
                    type: "customrecord_bc_sub_change_req",
                    filters:
                        [
                            ["internalid", "is", recId]
                        ],
                    columns:
                        [
                            search.createColumn({
                                name: "custcol_bc_proj_org_value",
                                join: "CUSTRECORD_BC_SUB_CR_RELATED_SUBCONTRACT",
                                summary: "SUM",
                                sort: search.Sort.ASC
                            })
                        ]
                });
                searchObj.run().each(function (result) {
                    log.debug('result', result)
                    originalSum = result.getValue({
                        name: "custcol_bc_proj_org_value",
                        join: "CUSTRECORD_BC_SUB_CR_RELATED_SUBCONTRACT",
                        summary: "SUM"
                    });
                    return true;
                });
                log.debug('Original Subcontract Sum', originalSum);
                return originalSum;

            } catch (e) {
                log.debug('Error', e)
            }
        }

        function getNetChangePreviousCo(relatedPo, recId){
            try {

                var netChange = 0;
                var searchObj = search.create({
                    type: "customrecord_bc_sub_change_req_line",
                    filters:
                        [
                            ["custrecord_bc_sub_cr_line_subcontract","anyof",relatedPo],
                            "AND",
                            ["custrecord_bc_sub_cr_line_change_request.internalidnumber","lessthan",recId]
                        ],
                    columns:
                        [
                            search.createColumn({
                                name: "custrecord_bc_sub_cr_line_amount",
                                summary: "SUM",
                                sort: search.Sort.ASC
                            })
                        ]
                });
                searchObj.run().each(function (result) {
                    log.debug('result', result)
                    netChange = Number(result.getValue({
                        name: "custrecord_bc_sub_cr_line_amount",
                        summary: "SUM"
                    }));
                    return true;
                });
                log.debug('netChange', netChange)
                return netChange;

            } catch (e) {
                log.debug('Get ASA Lines  Error', e)
            }
        }

        function getDisbursementTransactionIds(recId) {
            try {
                log.debug('recId', recId)
                var disbursementTranIdsSearch = search.create({
                    type: "transaction",
                    filters:
                        [
                            ["custcol_bc_tm_line_id", "isnotempty", ""],
                            "AND",
                            ["mainline", "is", "F"],
                            "AND",
                            ["groupedto", "anyof", recId]
                        ],
                    columns:
                        [
                            search.createColumn({
                                name: "internalid",
                                join: "CUSTCOL_BC_TM_SOURCE_TRANSACTION",
                                summary: "GROUP",
                                label: "Internal ID",
                                sort: search.Sort.ASC
                            })
                        ]
                });

                var results = disbursementTranIdsSearch.run().getRange({start: 0, end: 1000});
                var ids = [];
                for (var i = 0; i < results.length; i++) {
                    var result = results[i];
                    ids.push(
                        result.getValue({
                            name: "internalid",
                            join: "CUSTCOL_BC_TM_SOURCE_TRANSACTION",
                            summary: "GROUP"
                        })
                    );
                }
                log.debug('ids', ids)
                return ids;
            } catch (e) {
                log.debug('Get Disbursement Txn Ids error', e)
                return [];
            }
        }

        function getDisbursementLines(ids) {
            try {
                log.debug('ids', ids)
                var disbursementSearch = search.create({
                    type: "transaction",
                    filters: [
                        ["internalid", "anyof", ids],
                        "AND",
                        ["mainline", "is", "F"],
                        "AND",
                        ["taxline", "is", "F"]
                    ],
                    columns: [
                        search.createColumn({name: "memo", label: "Memo"}),
                        search.createColumn({name: "amount", label: "Amount"})
                    ]
                });

                var results = disbursementSearch.run().getRange({start: 0, end: 1000});
                var data = [];
                for (var i = 0; i < results.length; i++) {
                    var result = results[i];
                    data.push({
                        memo: result.getValue({name: "memo"}),
                        amount: parseFloat(result.getValue({name: "amount"}) || 0)
                    });
                }
                log.debug('data', data)
                return data;

            } catch (e) {
                log.debug('Error in getDisbursementLines', e.toString());
                return [];
            }
        }

        function escapeXml(str) {
            if (str === null || str === undefined || str === '') return '';
            return String(str)
                .replace(/&/g, '&amp;')
                .replace(/</g, '&lt;')
                .replace(/>/g, '&gt;')
                .replace(/"/g, '&quot;')
                .replace(/'/g, '&#39;');
        }

        return {
            onRequest: onRequest
        };
    });