/**
 * @NApiVersion 2.1
 * @NScriptType UserEventScript
 */
define(['N/ui/serverWidget', 'N/url', 'N/record', 'N/search'], (serverWidget, url, record, search) => {
    function beforeLoad(scriptContext) {
        if (scriptContext.type !== scriptContext.UserEventType.VIEW) return;
        
        var rec = scriptContext.newRecord;
        var recId = rec.id;
        var form = scriptContext.form;

        // Purchase Order: NTD Mechanical (subsidiary 40) only, and only when at least
        // one active Subcontract Change Request is linked to the PO
        if (rec.type === record.Type.PURCHASE_ORDER) {
            if (String(rec.getValue('subsidiary')) !== '40') return;
            try {
                var hasScr = search.create({
                    type: 'customrecord_bc_sub_change_req',
                    filters: [
                        ['custrecord_bc_sub_cr_related_subcontract', 'anyof', recId],
                        'AND',
                        ['isinactive', 'is', 'F']
                    ]
                }).runPaged({ pageSize: 5 }).count > 0;
                if (!hasScr) return;

                var poSuiteletUrl = url.resolveScript({
                    scriptId: 'customscript_bc_sl_rgd_subcontract_pdf',
                    deploymentId: 'customdeploy_bc_sl_rgd_subcontract_pdf',
                    params: { 'recid': recId, 'rectype': 'po' }
                });
                form.addButton({
                    id: 'custpage_print',
                    label: 'Print Subcontract Change Order',
                    functionName: "window.open('" + poSuiteletUrl + "')"
                });
            } catch (e) {
                log.debug('Failed to add PO print button', e);
            }
            return;
        }

        var relatedSoId = rec.getValue('custrecord_bc_sub_cr_related_contract');
        
        log.debug('relatedSoId', relatedSoId);
        
        // Remove the early return check - let the button be added regardless
        
        try {
            // Only attempt to load SO if relatedSoId exists
            if (relatedSoId) {
                var soRec = record.load({
                    type: record.Type.SALES_ORDER,
                    id: relatedSoId,
                    isDynamic: false
                });
                // var subsidiary = soRec.getValue('subsidiary');
                // if (subsidiary != 15) return;
            }
            
            var suiteletUrl = url.resolveScript({
                scriptId: 'customscript_bc_sl_rgd_subcontract_pdf',
                deploymentId: 'customdeploy_bc_sl_rgd_subcontract_pdf',
                params: { 'recid': recId }
            });
            
            form.addButton({
                id: 'custpage_print',
                label: 'Print Subcontract Pdf',
                functionName: "window.open('" + suiteletUrl + "')"
            });
        } catch (e) {
            log.debug('Failed to load related SO or add button', e);
        }
    }
    
    return {beforeLoad};
});