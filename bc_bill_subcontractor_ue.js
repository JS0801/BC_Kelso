/**
 * @NApiVersion 2.1
 * @NScriptType UserEventScript
 * @NModuleScope SameAccount
 */
define([], () => {

    const WALLACE_SUB = '19';

    const beforeLoad = (context) => {
        if (context.type !== context.UserEventType.VIEW) return;

        const subsidiary = String(context.newRecord.getValue({ fieldId: 'subsidiary' }));

        if (subsidiary === WALLACE_SUB) {
            context.form.clientScriptModulePath = './bc_bill_subcontractor_cs.js';
            context.form.addButton({
                id: 'custpage_bill_subcontractor',
                label: 'Bill Subcontractor',
                functionName: 'goToBillSubcontractor'
            });
            context.form.removeButton({ id: 'bill' });
        }
    };

    return { beforeLoad };
});