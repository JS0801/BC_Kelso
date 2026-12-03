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
define(['N/render', 'N/record', 'N/log'], (render, record, log) => {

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
const poRecord = record.load({
    type: recType,
    id: Number(recId),
    isDynamic: false
});

const renderer = render.create();

renderer.setTemplateByScriptId({
    scriptId: 'CUSTTMPL_677_6962009_651'
});

renderer.addRecord({
    templateName: 'record',
    record: poRecord
});

// Required for the subsidiary-based branches in your XML.
const subsidiaryId = poRecord.getValue({
    fieldId: 'subsidiary'
});

// if (subsidiaryId) {
//     renderer.addRecord({
//         templateName: 'subsidiary',
//         record: record.load({
//             type: record.Type.SUBSIDIARY,
//             id: Number(subsidiaryId),
//             isDynamic: false
//         })
//     });
// }

const pdfFile = renderer.renderAsPdf();

response.writeFile({
    file: pdfFile,
    isInline: true
});

        } catch (e) {
            log.error({ title: `onRequest ${e.name}`, details: `${e.message}\n${e.stack}` });
            response.write(`Unable to generate PDF: ${e.message}`);
        }
    };

    return { onRequest };
});