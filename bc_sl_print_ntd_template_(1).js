/**
 * @NApiVersion 2.1
 * @NScriptType Suitelet
 * @NModuleScope SameAccount
 *
 * Prints the transaction passed in (recType / recId) as a PDF and returns it
 * inline so it opens in the browser tab.
 *
 * Uses render.transaction() so the template gets the same data as the
 * standard Print button (record, subsidiary, companyInformation, etc.).
 * The PDF template used is the one set on the transaction's custom form.
 */
define(['N/render', 'N/search', 'N/log'], (render, search, log) => {

    const onRequest = (context) => {
        const { request, response } = context;

        try {
            const recType = request.parameters.recType;
            const recId = request.parameters.recId;

            if (!recType || !recId) {
                response.write('Missing record type or ID.');
                return;
            }

            // Print with the transaction's own custom form (e.g. 338)
            // const lookup = search.lookupFields({
            //     type: recType,
            //     id: recId,
            //     columns: ['customform']
            // });
            const formId = 387;

            const options = {
                entityId: Number(recId),
                printMode: render.PrintMode.PDF,
                inCustLocale: true
            };
          //  if (formId) options.formId = Number(formId);

            const pdfFile = render.transaction(options);
            response.writeFile({ file: pdfFile, isInline: true });

        } catch (e) {
            log.error({ title: `onRequest ${e.name}`, details: `${e.message}\n${e.stack}` });
            response.write(`Unable to generate PDF: ${e.message}`);
        }
    };

    return { onRequest };
});