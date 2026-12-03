/**
 * @NApiVersion 2.1
 * @NScriptType UserEventScript
 * @NModuleScope SameAccount
 * @contact sales@bluecollar.cloud
 */
define(["require", "exports", "N/log", "N/runtime", "N/ui/serverWidget", "../BCErrorCommons/BCErrorCommons", "../BCBudgetModels/BCBypassScripts", "../BCBudgetServices/BCBypassScriptsService", "N/file"], function (require, exports, log, runtime, serverWidget, BCErrorCommons_1, BCBypassScripts_1, BCBypassScriptsService_1) {
    Object.defineProperty(exports, "__esModule", { value: true });
    exports.afterSubmit = exports.beforeSubmit = exports.beforeLoad = void 0;
    function isSaveEvent(pContext) {
        var type = pContext.type, UserEventType = pContext.UserEventType;
        return BCBypassScripts_1.BCBypassScripts.isCreateLike(pContext) || type === UserEventType.EDIT || type === UserEventType.XEDIT;
    }
    // Every new record (create, copy, transform, generated purchase order) starts unchecked so a bypass never carries over; in the UI, a user without the permission sees the box disabled
    // and the client scripts read the permission from a hidden seed field. A generated purchase order is never honored, so its form offers no bypass either.
    function beforeLoad(pContext, bypassService) {
        if (bypassService === void 0) { bypassService = null; }
        if (!BCBypassScripts_1.BCBypassScripts.isCreateLike(pContext) && pContext.type !== pContext.UserEventType.EDIT)
            return;
        var fieldId = BCBypassScripts_1.BCBypassScripts.fields.bypassScripts;
        try {
            if (BCBypassScripts_1.BCBypassScripts.isCreateLike(pContext) && BCBypassScripts_1.BCBypassScripts.isChecked(pContext.newRecord.getValue({ fieldId: fieldId })))
                pContext.newRecord.setValue({ fieldId: fieldId, value: false });
            if (runtime.executionContext !== runtime.ContextType.USER_INTERFACE)
                return;
            if (!bypassService)
                bypassService = new BCBypassScriptsService_1.BCBypassScriptsService();
            var permitted = !BCBypassScripts_1.BCBypassScripts.isGenerated(pContext) && bypassService.isPermitted();
            var seed = pContext.form.addField({
                id: BCBypassScripts_1.BCBypassScripts.clientFields.permitted,
                type: serverWidget.FieldType.LONGTEXT,
                label: BCBypassScripts_1.BCBypassScripts.clientFields.permitted,
            });
            seed.updateDisplayType({ displayType: serverWidget.FieldDisplayType.HIDDEN });
            seed.defaultValue = BCBypassScripts_1.BCBypassScripts.toSeed(permitted);
            if (permitted)
                return;
            var field = pContext.form.getField({ id: fieldId });
            if (field)
                field.updateDisplayType({ displayType: serverWidget.FieldDisplayType.DISABLED });
        }
        catch (beforeLoadError) {
            log.error("BCBypassScriptsUserEvent.beforeLoad", "".concat(pContext.newRecord.type, " ").concat(pContext.newRecord.id, ": ").concat(beforeLoadError.message, " ").concat(beforeLoadError.stack));
        }
    }
    exports.beforeLoad = beforeLoad;
    // The real gate: UI, CSV, web services and scripts all save through here. Only a newly checked box needs the permission,
    // so a user without it can still edit a record someone else checked (the bypass just isn't honored for them).
    function beforeSubmit(pContext, bypassService) {
        if (bypassService === void 0) { bypassService = null; }
        if (!isSaveEvent(pContext))
            return;
        if (!BCBypassScripts_1.BCBypassScripts.isCheckedOn(pContext))
            return;
        var fieldId = BCBypassScripts_1.BCBypassScripts.fields.bypassScripts;
        if (BCBypassScripts_1.BCBypassScripts.neverStartsBypassed(pContext, runtime.executionContext === runtime.ContextType.USER_INTERFACE)) {
            pContext.newRecord.setValue({ fieldId: fieldId, value: false });
            var origin_1 = BCBypassScripts_1.BCBypassScripts.isGenerated(pContext) ? "records generated from a sales order" : "records created outside the UI";
            log.audit("BCBypassScriptsUserEvent.beforeSubmit", "New ".concat(pContext.newRecord.type, " (").concat(pContext.type, ", ").concat(runtime.executionContext, "): Bypass BC Scripts cleared, ").concat(origin_1, " never start bypassed"));
            return;
        }
        if (!BCBypassScripts_1.BCBypassScripts.isCreateLike(pContext) && BCBypassScripts_1.BCBypassScripts.isChecked(pContext.oldRecord.getValue({ fieldId: fieldId })))
            return;
        if (!bypassService)
            bypassService = new BCBypassScriptsService_1.BCBypassScriptsService();
        if (!bypassService.isPermitted())
            throw BCErrorCommons_1.BCErrorCommons.newBypassScriptsPermissionError();
    }
    exports.beforeSubmit = beforeSubmit;
    // The record is already saved, so the audit line never blocks it. Any persisted action (approve, reject, cancel...) can be
    // processed with the bypass honored, so only a delete skips the audit. The box is then unchecked: a bypass covers one save,
    // and a save made from a user event doesn't run the BCP scripts again.
    function afterSubmit(pContext, bypassService) {
        if (bypassService === void 0) { bypassService = null; }
        if (pContext.type === pContext.UserEventType.DELETE)
            return;
        if (!BCBypassScripts_1.BCBypassScripts.isCheckedOn(pContext))
            return;
        if (!bypassService)
            bypassService = new BCBypassScriptsService_1.BCBypassScriptsService();
        var recordLabel = "".concat(pContext.newRecord.type, " ").concat(pContext.newRecord.id);
        try {
            if (!bypassService.isHonored(pContext))
                return;
            var user = runtime.getCurrentUser();
            var boxState = "box unchecked for the next save";
            try {
                bypassService.clearBypass(String(pContext.newRecord.type), String(pContext.newRecord.id));
            }
            catch (clearError) {
                boxState = "box could NOT be unchecked and stays checked (".concat(clearError.message, ")");
                // A box that stays checked honors every later save by a permitted user, so it must stand out in the script log
                log.error("BCBypassScriptsUserEvent.afterSubmit", "Bypass BC Scripts could not be unchecked on ".concat(recordLabel, ": ").concat(clearError.message));
            }
            log.audit("BCBypassScriptsUserEvent.afterSubmit", "Bypass BC Scripts honored on ".concat(recordLabel, ": user ").concat(user.id, " (").concat(user.name, "), role ").concat(user.role, " (").concat(user.roleId, "), context ").concat(runtime.executionContext, ", event ").concat(pContext.type, "; ").concat(boxState));
        }
        catch (afterSubmitError) {
            log.error("BCBypassScriptsUserEvent.afterSubmit", "".concat(recordLabel, ": ").concat(afterSubmitError.message, " ").concat(afterSubmitError.stack));
        }
    }
    exports.afterSubmit = afterSubmit;
});
