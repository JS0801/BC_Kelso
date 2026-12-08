/**
 * @NApiVersion 2.1
 * @NScriptType UserEventScript
 */
define(['N/ui/serverWidget', 'N/url', 'N/record'], (serverWidget, url, record) => {
    function beforeLoad(scriptContext) {
        if (scriptContext.type !== scriptContext.UserEventType.VIEW) return;
        
        var rec = scriptContext.newRecord;
        var recId = rec.id;
        var form = scriptContext.form;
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