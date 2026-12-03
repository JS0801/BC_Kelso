/**
* Intellectual Property Notice
* This file is the intellectual property of BlueCollar.
* Unauthorized modification, distribution, or use of this file,
* in whole or in part, is strictly prohibited.
*/
/**
 * @NApiVersion 2.1
 * @NScriptType UserEventScript
 */
define(['N/log', 'N/runtime', 'N/url'], function (log, runtime, url) {

  // Print NTD Template button settings
  const NTD_PRINT = {
    subsidiaryId: '40',
    customFormId: '338',
    regularPoField: 'custbodyntd_regular_po',
    suiteletScriptId: 'customscript_bc_sl_print_ntd_tmplt',
    suiteletDeploymentId: 'customdeploy_bc_sl_print_ntd_tmplt'
  };

  /**
   * @param stValue
   */
  function isEmpty(stValue) {
    return stValue === 'none' || stValue === '' || stValue == null || stValue === undefined || stValue.constructor === Array && stValue.length === 0 || stValue.constructor === Object && Object.keys(stValue).length === 0;
  }

  /**
   * Checkbox values come back as boolean in 2.x, but guard for 'T' just in case.
   * @param value
   */
  function isChecked(value) {
    return value === true || value === 'T';
  }

  const beforeLoad = scriptContext => {
    if (scriptContext.type !== scriptContext.UserEventType.VIEW) return;

    // Each button is independent so one failing or not qualifying doesn't block the other
    addChangeOrderButton(scriptContext);
    addPrintNtdButton(scriptContext);
  };

  /**
   * Existing logic: Print Change Orders button for APG subcontract POs.
   */
  const addChangeOrderButton = scriptContext => {
    try {
      const {
        newRecord
      } = scriptContext;
      const apgSubsidiaryId = runtime.getCurrentScript().getParameter({
        name: 'custscript_bc_apg_po_print_co_sub'
      });
      const isSubcontract = newRecord.getValue('custbody_bc_po_is_subcontract') || false;
      const subsidiary = newRecord.getValue('subsidiary');
      if (isEmpty(subsidiary) || String(subsidiary) !== String(apgSubsidiaryId)) return;
      if (!isSubcontract) return;
      const suiteletUrl = url.resolveScript({
        scriptId: 'customscript_bc_apg_po_change_order_sl',
        deploymentId: 'customdeploy_bc_apg_po_change_order_sl',
        params: {
          recordid: newRecord.id
        }
      });
      scriptContext.form.addButton({
        id: 'custpage_print_change_orders_btn',
        label: 'Print Change Orders',
        functionName: `window.open('${suiteletUrl}', '_blank');`
      });
      log.debug('bc_apg_po_print_change_order_ue', `Button added for PO ${newRecord.id}`);
    } catch (error) {
      log.error('failed@addChangeOrderButton', error);
    }
  };

  /**
   * Print PDF button for the NTD Advanced PDF template.
   * Shows only when subsidiary = 40, custom form = 338, and Regular PO is checked.
   */
  const addPrintNtdButton = scriptContext => {
    try {
      const {
        newRecord
      } = scriptContext;
      const subsidiary = newRecord.getValue('subsidiary');
      const isSubCon = newRecord.getValue('custbody_bc_po_is_subcontract');
      const isRegularPo = isChecked(newRecord.getValue(NTD_PRINT.regularPoField));
      log.debug("GET VALUES", isRegularPo +" , "+subsidiary+", "+isSubCon);
      if (isEmpty(subsidiary) || String(subsidiary) !== NTD_PRINT.subsidiaryId) return;
      if (!isSubCon) return;
      if (!isRegularPo) return;

      const suiteletUrl = url.resolveScript({
        scriptId: NTD_PRINT.suiteletScriptId,
        deploymentId: NTD_PRINT.suiteletDeploymentId,
        params: {
          recType: newRecord.type,
          recId: newRecord.id
        }
      });
scriptContext.form.addButton({
  id: 'custpage_bc_print_ntd_btn',
  label: 'Print PDF',
  functionName: `window.open('${suiteletUrl}', '_blank');`
});
      log.debug('bc_apg_po_print_change_order_ue', `Print PDF button added for PO ${newRecord.id}`);
    } catch (error) {
      log.error('failed@addPrintNtdButton', error);
    }
  };

  return {
    beforeLoad
  };
});