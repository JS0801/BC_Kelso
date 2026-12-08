/**
 * @NApiVersion 2.1
 * @NScriptType UserEventScript
 */
define(['N/url'],

    (url) => {
        const beforeLoad = (scriptContext) => {
            try {
                //if (scriptContext.type == scriptContext.UserEventType.VIEW) return;

                var form = scriptContext.form;
                var objRec = scriptContext.newRecord;
                var SUBSIDIARY_FREY_LUTZ = 8;
                var SUBSIDIARY_RGD = 15;

                if (objRec.getValue('subsidiary') == SUBSIDIARY_FREY_LUTZ) {
                  var customForm = objRec.getValue({fieldId: 'customform'})
                  log.debug('customform', customForm)
                  if (customForm == 338) {
                    form.setTemplateByScriptId('CUSTTMPL_431_6962009_440');
                  }
                    var suiteletUrl = url.resolveScript({
                        scriptId: 'customscript_bc_sl_subcon_po_pdf',
                        deploymentId: 'customdeploy_bc_sl_subcon_po_pdf',
                        params: {
                            poId: objRec.id
                        }
                    });

                    form.addButton({
                        id: 'custpage_print',
                        label: 'Print Subcontract Agreement',
                        functionName: "window.open('" + suiteletUrl + "', '_blank')"
                    });

                } else if(objRec.getValue('subsidiary') == SUBSIDIARY_RGD) {
                    var printLayout = objRec.getValue('custbody_bc_print_layout');
                    if (printLayout == 2) {
                        var suiteletUrl = url.resolveScript({
                            scriptId: 'customscript_bc_sl_rgd_large_pdf',
                            deploymentId: 'customdeploy_bc_sl_rgd_large_pdf',
                            params: {
                                poId: objRec.id
                            }
                        });

                        form.addButton({
                            id: 'custpage_print_large',
                            label: 'Print Large Equipment PDF',
                            functionName: "window.open('" + suiteletUrl + "', '_blank')"
                        });

                        form.removeButton('print');
                    }
                }

            } catch (e) {
                log.debug('Error', e)
            }

        }

        return {beforeLoad}

    });
