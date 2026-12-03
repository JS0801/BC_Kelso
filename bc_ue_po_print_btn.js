/**
 * @NApiVersion 2.1
 * @NScriptType UserEventScript
 */
define(['N/record', 'N/runtime', 'N/url'], (record, runtime, url) => {

    const beforeLoad = (context) => {
        try {
            if (context.type !== context.UserEventType.VIEW) return;

            const MUSLIN_MECHANICAL_SUBSIDIARY_ID = 13;
            const NTD_SUBSIDIARY_ID = 40;
            // const CUSTOM_FORM_ID = 338;

            const rec = context.newRecord;

            const subsidiary = rec.getValue('subsidiary');  
            const bcSubContact = rec.getValue('custbody_bc_po_is_subcontract');
            const isRegularPO = rec.getValue('custbodyntd_regular_po');
            const projId = rec.getValue('cseg_bc_project');
            const poId = rec.id;
            log.debug("GET VALUES", subsidiary == MUSLIN_MECHANICAL_SUBSIDIARY_ID || subsidiary == NTD_SUBSIDIARY_ID)
            if ((subsidiary == MUSLIN_MECHANICAL_SUBSIDIARY_ID || subsidiary == NTD_SUBSIDIARY_ID) && bcSubContact && !isRegularPO) {

                // Generate Suitelet URL to handle printing
                const suiteUrl = url.resolveScript({
                    scriptId: 'customscript_bc_po_custom_pdf_print_sl',
                    deploymentId: 'customdeploy_bc_po_custom_pdf_print_sl',
                    params: { poId: poId, projId: projId, subId: subsidiary }
                });

                context.form.addButton({
                    id: 'custpage_print_custom_po',
                    label: 'Print SubContract',
                    functionName: `window.open('${suiteUrl}', '_blank');`
                });
            }

        } catch (e) {
            log.error('beforeLoad error', e);
        }
    };

    return { beforeLoad };
});
