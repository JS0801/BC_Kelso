/**
 * @NApiVersion 2.1
 * @NScriptType UserEventScript
 * @NModuleScope SameAccount
 * @contact sales@bluecollar.cloud
 */
define(["require", "exports", "N/log", "N/runtime", "N/ui/serverWidget", "../BCBudgetModels/BCTransactionModel", "../BCBudgetModels/BCTransactionLinesValidation", "../BCBudgetServices/BCTransactionLinesValidationService"], function (require, exports, log, runtime, serverWidget, BCTransactionModel_1, BCTransactionLinesValidation_1, BCTransactionLinesValidationService_1) {
    Object.defineProperty(exports, "__esModule", { value: true });
    exports.collectLineValidationRequest = exports.beforeLoad = void 0;
    var validSublists = ["item", "expense", "line", "inventory", "timeitem"];
    var PROJECT_FIELD = BCTransactionModel_1.Transaction.fields.bcProject.split(".")[1];
    var COST_CODE_FIELD = BCTransactionModel_1.Transaction.fields.costCode.split(".")[1];
    var ITEM_FIELD = BCTransactionModel_1.Transaction.lineFields.item;
    /**
     * Hands BCTransactionLinesValidatorClientScript the data it would otherwise fetch with blocking
     * calls. The payload is additive: when it is missing or incomplete the client keeps today's path.
     */
    function beforeLoad(pContext, lineValidationSvc) {
        if (lineValidationSvc === void 0) { lineValidationSvc = null; }
        if (runtime.executionContext !== runtime.ContextType.USER_INTERFACE || !pContext.form)
            return;
        if ([pContext.UserEventType.CREATE, pContext.UserEventType.COPY, pContext.UserEventType.TRANSFORM, pContext.UserEventType.EDIT].indexOf(pContext.type) === -1)
            return;
        try {
            if (!lineValidationSvc)
                lineValidationSvc = new BCTransactionLinesValidationService_1.BCTransactionLinesValidationService();
            var payload = lineValidationSvc.buildPayload(collectLineValidationRequest(pContext.newRecord), { includePreferences: true, includeEndpoints: true });
            addPayloadField(pContext.form, payload);
        }
        catch (error) {
            log.error("BCTransactionLinesValidatorUserEvent beforeLoad", "Error building the line validation payload: ".concat(error));
        }
    }
    exports.beforeLoad = beforeLoad;
    function collectLineValidationRequest(newRecord) {
        var request = { projectIds: [], itemIds: [], pairs: [] };
        var seen = {};
        var bodyProjectId = readBodyValue(newRecord, PROJECT_FIELD);
        addUnique(request.projectIds, bodyProjectId, "p", seen);
        addPair(request.pairs, bodyProjectId, readBodyValue(newRecord, COST_CODE_FIELD), seen);
        validSublists.forEach(function (sublistId) {
            var lineCount = getLineCount(newRecord, sublistId);
            for (var line = 0; line < lineCount; line++) {
                // the client falls back to the header project when the line has none
                var projectId = readLineValue(newRecord, sublistId, PROJECT_FIELD, line) || bodyProjectId;
                addUnique(request.projectIds, projectId, "p", seen);
                addUnique(request.itemIds, readLineValue(newRecord, sublistId, ITEM_FIELD, line), "i", seen);
                addPair(request.pairs, projectId, readLineValue(newRecord, sublistId, COST_CODE_FIELD, line), seen);
            }
        });
        return request;
    }
    exports.collectLineValidationRequest = collectLineValidationRequest;
    function addPayloadField(form, payload) {
        var field = form.addField({
            id: BCTransactionLinesValidation_1.BCTransactionLinesValidation.fieldId,
            type: serverWidget.FieldType.INLINEHTML,
            label: BCTransactionLinesValidation_1.BCTransactionLinesValidation.fieldId
        });
        // escaping "<" keeps any "</script>" inside a name from closing the block
        var json = JSON.stringify(payload).replace(/</g, "\\u003c");
        field.defaultValue = "<script type=\"application/json\" id=\"".concat(BCTransactionLinesValidation_1.BCTransactionLinesValidation.scriptElementId, "\">").concat(json, "</script>");
    }
    function getLineCount(newRecord, sublistId) {
        try {
            return newRecord.getLineCount({ sublistId: sublistId });
        }
        catch (e) {
            // Sublist doesn't exist on this record type
            return 0;
        }
    }
    function readBodyValue(newRecord, fieldId) {
        try {
            var value = newRecord.getValue({ fieldId: fieldId });
            return value ? value.toString() : null;
        }
        catch (e) {
            return null;
        }
    }
    function readLineValue(newRecord, sublistId, fieldId, line) {
        try {
            var value = newRecord.getSublistValue({ sublistId: sublistId, fieldId: fieldId, line: line });
            return value ? value.toString() : null;
        }
        catch (e) {
            return null;
        }
    }
    function addUnique(ids, id, kind, seen) {
        if (!id || seen["".concat(kind, ":").concat(id)] === true)
            return;
        seen["".concat(kind, ":").concat(id)] = true;
        ids.push(id);
    }
    function addPair(pairs, projectId, costCodeId, seen) {
        if (!projectId || !costCodeId)
            return;
        var key = "c:".concat(BCTransactionLinesValidation_1.BCTransactionLinesValidation.hierarchyKey(projectId, costCodeId));
        if (seen[key] === true)
            return;
        seen[key] = true;
        pairs.push({ projectId: projectId, costCodeId: costCodeId });
    }
});
