/**
 * @NApiVersion 2.1
 * @NScriptType Suitelet
 */
define(['N/record', 'N/log'], function (record, log) {

    function onRequest(context) {
        var jeId = context.request.parameters.jeId;

        if (!jeId) {
            context.response.write('Missing JE ID');
            return;
        }

        var jeRec = record.load({
            type: record.Type.JOURNAL_ENTRY,
            id: jeId,
            isDynamic: false
        });

        // Make your simple edit here
        jeRec.setValue({
            fieldId: 'memo',
            value: 'Updated by Suitelet'
        });

        var savedId = jeRec.save({
            enableSourcing: true,
            ignoreMandatoryFields: true
        });

        log.debug('JE updated by Suitelet', savedId);

        context.response.write('JE updated: ' + savedId);
    }

    return {
        onRequest: onRequest
    };
});
