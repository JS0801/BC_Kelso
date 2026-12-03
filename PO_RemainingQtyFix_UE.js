/**
 * @NApiVersion 2.1
 * @NScriptType UserEventScript
 * @NModuleScope SameAccount
 *
 * Adds a "Fix Remaining Qty" button to the Purchase Order record (view mode,
 * subsidiary 13 only) that recalculates custcol_remaining_pty on this PO's
 * lines from billed activity. Same correction logic as the batch "Remaining
 * Qty Bill PO Mismatch" scheduled script, scoped to a single PO.
 *
 * Button -> PO_RemainingQtyFix_CS.js -> PO_RemainingQtyFix_SL.js
 */
define(['N/ui/serverWidget'], (serverWidget) => {

    const SUBSIDIARY = '13';

    const beforeLoad = (context) => {
        if (context.type !== context.UserEventType.VIEW) return;

        const rec = context.newRecord;
        const subsidiary = rec.getValue({ fieldId: 'subsidiary' });
        if (String(subsidiary) !== SUBSIDIARY) return;

        const form = context.form;
        form.clientScriptModulePath = './PO_RemainingQtyFix_CS.js';

        form.addButton({
            id: 'custpage_fix_remaining_qty',
            label: 'Fix Remaining Qty',
            functionName: 'fixRemainingQty'
        });
    };

    return { beforeLoad };
});
