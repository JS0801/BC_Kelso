/**
 * @NApiVersion 2.1
 * @NScriptType UserEventScript
 * @NModuleScope SameAccount
 * @contact sales@bluecollar.cloud
 *
 * Copyright © 2025 Blue Collar Cloud.
 * All rights reserved.
 */
define(["require", "exports", "../BCBudgetServices/BCCachedProjectService", "../BCBudgetModels/BCTransactionModel", "../BCBudgetServices/BCCustomSegmentService", "../BCBudgetServices/BCCachedCustomSegmentService", "../BCBudgetServices/BCGlobalPreferencesService", "../BCBudgetServices/BCSegmentSourcingService", "../BCBudgetModels/BCProjectCustomSegment", "../BCBudgetModels/BCSegmentSourcing", "../BCBudgetServices/BCItemService", "N/log", "N/runtime", "N/ui/serverWidget", "N/url", "../BCBudgetModels/BCProjectSuitelet", "../BCBudgetServices/BCBypassScriptsService"], function (require, exports, BCCachedProjectService_1, BCTransactionModel_1, BCCustomSegmentService_1, BCCachedCustomSegmentService_1, BCGlobalPreferencesService_1, BCSegmentSourcingService_1, BCProjectCustomSegment_1, BCSegmentSourcing_1, BCItemService_1, log, runtime, serverWidget, url, BCProjectSuitelet_1, BCBypassScriptsService_1) {
    Object.defineProperty(exports, "__esModule", { value: true });
    exports.handleSourceProjectSegments = exports.beforeSubmit = exports.beforeLoad = void 0;
    function newExecutionCaches() {
        return { projects: {}, filteredByValues: {} };
    }
    /** Custom segment configuration (which fields the project segment is filtered by) is account metadata, not record data, so it is kept for the module lifetime. */
    var projectFilteredFieldsCache = {};
    var validTransactionTypes = ['salesorder', 'invoice', 'purchaseorder', 'vendorbill', 'vendorcredit', 'expensereport', 'check', 'customtransaction_bc_revenue', 'customtransaction_bc_subc_retainage', 'customtransaction_bc_resource_cost_jrnl', 'inventoryadjustment', 'transferorder', 'cashsale', 'opportunity', 'estimate', 'deposit', 'timebill', 'timesheet', 'journalentry', 'purchaserequisition', 'creditcardcharge', 'creditcardrefund'];
    var validSublists = ["item", "expense", "line", "timeitem", "inventory"];
    var MIN_REMAINING_USAGE = 20;
    function beforeLoad(pContext, bcProjectService, customSegmentService, globalPreferencesService) {
        if (bcProjectService === void 0) { bcProjectService = null; }
        if (customSegmentService === void 0) { customSegmentService = null; }
        if (globalPreferencesService === void 0) { globalPreferencesService = null; }
        if (validTransactionTypes.indexOf("".concat(pContext.newRecord.type).toLowerCase()) === -1) {
            return;
        }
        // Only run on create and edit modes - view mode doesn't need segment sourcing
        if ([pContext.UserEventType.CREATE, pContext.UserEventType.COPY, pContext.UserEventType.TRANSFORM, pContext.UserEventType.EDIT].indexOf(pContext.type) === -1) {
            return;
        }
        addSegmentSourcingEndpoint(pContext);
        try {
            if (!bcProjectService)
                bcProjectService = new BCCachedProjectService_1.BCCachedProjectService();
            if (!customSegmentService)
                customSegmentService = new BCCachedCustomSegmentService_1.BCCachedCustomSegmentService();
            var caches_1 = newExecutionCaches();
            var projectIds = collectProjectIds(pContext.newRecord);
            warmCaches(caches_1, projectIds, bcProjectService, customSegmentService);
            logLowRemainingUsage(pContext.newRecord);
            // List level sourcing
            validSublists.forEach(function (id) {
                sourceSegments(caches_1, pContext.newRecord, id);
            });
            // Body level sourcing
            sourceSegments(caches_1, pContext.newRecord);
            addSegmentSourcingPayload(pContext, caches_1, projectIds, globalPreferencesService);
        }
        catch (error) {
            log.error("BCSourceProjectSegmentsUserEvent beforeLoad", "Error sourcing segments: ".concat(error));
        }
    }
    exports.beforeLoad = beforeLoad;
    function addSegmentSourcingEndpoint(pContext) {
        if (runtime.executionContext !== runtime.ContextType.USER_INTERFACE || !pContext.form)
            return;
        try {
            var suitelet = new BCProjectSuitelet_1.BCProjectSuitelet();
            var endpointField = pContext.form.addField({
                id: BCSegmentSourcing_1.BCSegmentSourcing.endpointFieldId,
                type: serverWidget.FieldType.TEXT,
                label: BCSegmentSourcing_1.BCSegmentSourcing.endpointFieldId
            });
            endpointField.updateDisplayType({ displayType: serverWidget.FieldDisplayType.HIDDEN });
            endpointField.defaultValue = url.resolveScript({
                scriptId: suitelet.scriptId,
                deploymentId: suitelet.deploymentId,
                params: { handler: "project_data", dataset: "get_segment_sourcing" }
            });
        }
        catch (error) {
            log.error("BCSourceProjectSegmentsUserEvent beforeLoad", "Error resolving the segment sourcing endpoint: ".concat(error));
        }
    }
    /**
     * Hands the client script the data it would otherwise fetch with four blocking Suitelet calls.
     * Skipped without a project on the record: a project chosen later is fetched by the client in one async call.
     */
    function addSegmentSourcingPayload(pContext, caches, projectIds, globalPreferencesService) {
        if (runtime.executionContext !== runtime.ContextType.USER_INTERFACE || !pContext.form || projectIds.length === 0)
            return;
        if (!globalPreferencesService)
            globalPreferencesService = new BCGlobalPreferencesService_1.BCGlobalPreferencesService();
        var payload = BCSegmentSourcingService_1.BCSegmentSourcingService.toPayload(projectIds, caches.projects, projectFilteredFieldsCache[BCProjectCustomSegment_1.BCProjectCustomSegment.type] || [], globalPreferencesService.isClientSideSegmentSourcingDisabled());
        var payloadField = pContext.form.addField({
            id: BCSegmentSourcing_1.BCSegmentSourcing.fieldId,
            type: serverWidget.FieldType.LONGTEXT,
            label: BCSegmentSourcing_1.BCSegmentSourcing.fieldId
        });
        payloadField.updateDisplayType({ displayType: serverWidget.FieldDisplayType.HIDDEN });
        payloadField.defaultValue = JSON.stringify(payload);
    }
    function beforeSubmit(pContext, bypassService) {
        if (bypassService === void 0) { bypassService = null; }
        var ignoreSegmentSourcing = pContext.newRecord.getValue({ fieldId: BCTransactionModel_1.Transaction.fields.ignoreSegmentSourcing }) || false;
        if (validTransactionTypes.indexOf("".concat(pContext.newRecord.type).toLowerCase()) > -1 && !ignoreSegmentSourcing) {
            if (!bypassService)
                bypassService = new BCBypassScriptsService_1.BCBypassScriptsService();
            if (bypassService.isHonored(pContext))
                return;
            log.audit("BCSourceProjectSegmentsUserEvent", "Processing source segments for transaction type ".concat(pContext.newRecord.type));
            handleSourceProjectSegments(pContext);
        }
    }
    exports.beforeSubmit = beforeSubmit;
    function handleSourceProjectSegments(pContext, bcProjectService, customSegmentService) {
        if (bcProjectService === void 0) { bcProjectService = null; }
        if (customSegmentService === void 0) { customSegmentService = null; }
        if (pContext.type === pContext.UserEventType.DELETE)
            return;
        if (!bcProjectService)
            bcProjectService = new BCCachedProjectService_1.BCCachedProjectService();
        if (!customSegmentService)
            customSegmentService = new BCCustomSegmentService_1.BCCustomSegmentService();
        var caches = newExecutionCaches();
        warmCaches(caches, collectProjectIds(pContext.newRecord), bcProjectService, customSegmentService);
        logLowRemainingUsage(pContext.newRecord);
        // List level sourcing
        validSublists.forEach(function (id) {
            sourceSegments(caches, pContext.newRecord, id, pContext);
        });
        // Body level sourcing
        sourceSegments(caches, pContext.newRecord, null, pContext);
    }
    exports.handleSourceProjectSegments = handleSourceProjectSegments;
    function getLineCount(newRecord, sublistId) {
        try {
            return newRecord.getLineCount({ sublistId: sublistId });
        }
        catch (e) {
            // Sublist doesn't exist on this record type
            return 0;
        }
    }
    /**
     * Distinct project ids referenced by the body and every valid sublist of the record, so the
     * caches can be warmed with a single fetch per execution instead of one per sublist.
     */
    function collectProjectIds(newRecord) {
        var projectFieldName = BCTransactionModel_1.Transaction.fields.bcProject.split(".")[1];
        var projectIds = [];
        var add = function (projectId) {
            if (!projectId)
                return;
            var projectIdAsStr = projectId.toString();
            if (projectIds.indexOf(projectIdAsStr) === -1)
                projectIds.push(projectIdAsStr);
        };
        add(newRecord.getValue({ fieldId: projectFieldName }));
        validSublists.forEach(function (sublistId) {
            var lineCount = getLineCount(newRecord, sublistId);
            for (var index = 0; index < lineCount; ++index) {
                add(newRecord.getSublistValue({ fieldId: projectFieldName, sublistId: sublistId, line: index }));
            }
        });
        return projectIds;
    }
    /**
     * Fetch every referenced project (and its filtered-segment values) with one search each for the
     * whole record, then attach the filteredBy values to the cached models.
     */
    function warmCaches(caches, projectIds, bcProjectService, customSegmentService) {
        if (projectIds.length === 0)
            return;
        var missingProjectIds = projectIds.filter(function (id) { return !caches.projects[id]; });
        if (missingProjectIds.length > 0) {
            var projects = bcProjectService.getAllBy(["internalid", "anyof", missingProjectIds]);
            projects.forEach(function (project) { caches.projects[project.id] = project; });
        }
        if (!projectFilteredFieldsCache[BCProjectCustomSegment_1.BCProjectCustomSegment.type])
            projectFilteredFieldsCache[BCProjectCustomSegment_1.BCProjectCustomSegment.type] = customSegmentService.getCustomSegmentFilters(BCProjectCustomSegment_1.BCProjectCustomSegment.type);
        var projectFilteredFields = projectFilteredFieldsCache[BCProjectCustomSegment_1.BCProjectCustomSegment.type];
        if (projectFilteredFields.length === 0)
            return;
        var cacheKeySuffix = projectFilteredFields.join(',');
        var idsToFetch = projectIds.filter(function (id) { return !caches.filteredByValues["".concat(id, "-").concat(cacheKeySuffix)]; });
        if (idsToFetch.length > 0) {
            var fetched_1 = bcProjectService.getFilteredByValues(idsToFetch, projectFilteredFields);
            idsToFetch.forEach(function (id) {
                caches.filteredByValues["".concat(id, "-").concat(cacheKeySuffix)] = fetched_1[id] || {};
            });
        }
        projectIds.forEach(function (id) {
            var projectModel = caches.projects[id];
            if (!projectModel)
                return;
            var filteredBy = caches.filteredByValues["".concat(id, "-").concat(cacheKeySuffix)];
            projectModel.filteredBy = Object.keys(filteredBy).length > 0 ? filteredBy : undefined;
        });
    }
    /**
     * The searches happen in warmCaches; the line loops that follow only read/write record values,
     * which cost no governance. Surface a low-usage state after the fetches so high-line-count
     * records are visible in the execution log without leaving any line unsourced.
     */
    function logLowRemainingUsage(newRecord) {
        var remainingUsage = runtime.getCurrentScript().getRemainingUsage();
        if (remainingUsage >= MIN_REMAINING_USAGE)
            return;
        var lineCounts = validSublists.map(function (id) { return "".concat(id, "=").concat(getLineCount(newRecord, id)); }).join(', ');
        log.audit("BCSourceProjectSegmentsUserEvent", "Low remaining usage (".concat(remainingUsage, ") after warming project caches for ").concat(newRecord.type, " ").concat(newRecord.id, "; lines: ").concat(lineCounts));
    }
    function logMissingProject(projectId, newRecord, sublistId, line) {
        var where = sublistId ? "".concat(sublistId, " line ").concat(line) : "body";
        log.audit("BCSourceProjectSegmentsUserEvent", "Project ".concat(projectId, " referenced on ").concat(where, " of ").concat(newRecord.type, " ").concat(newRecord.id, " was not returned by the project search; segments not sourced"));
    }
    function sourceSegments(caches, newRecord, sublistId, pContext) {
        var projectFieldName = BCTransactionModel_1.Transaction.fields.bcProject.split(".")[1];
        if (sublistId) {
            var lineCount = getLineCount(newRecord, sublistId);
            var itemService = new BCItemService_1.BCItemService();
            for (var index = 0; index < lineCount; ++index) {
                if (itemService.isItemGroupStructuralLine(newRecord, sublistId, index))
                    continue;
                var projectId = newRecord.getSublistValue({ fieldId: projectFieldName, sublistId: sublistId, line: index });
                if (projectId) {
                    var projectIdAsStr = projectId.toString();
                    var projectModel = caches.projects[projectIdAsStr];
                    if (!projectModel) {
                        logMissingProject(projectIdAsStr, newRecord, sublistId, index);
                        continue;
                    }
                    setSegmentationValueInRecord({ segment: "class", model: projectModel, rec: newRecord, sublistId: sublistId, line: index, pContext: pContext });
                    setSegmentationValueInRecord({ segment: "department", model: projectModel, rec: newRecord, sublistId: sublistId, line: index, pContext: pContext });
                    if (!isCommittedLine(newRecord, sublistId, index))
                        setSegmentationValueInRecord({ segment: "location", model: projectModel, rec: newRecord, sublistId: sublistId, line: index, pContext: pContext });
                }
            }
        }
        else {
            var projectId = newRecord.getValue({ fieldId: projectFieldName });
            if (projectId) {
                var projectModel = caches.projects[projectId.toString()];
                if (!projectModel) {
                    logMissingProject(projectId.toString(), newRecord);
                    return;
                }
                setSegmentationValueInRecord({ segment: "class", model: projectModel, rec: newRecord, pContext: pContext });
                setSegmentationValueInRecord({ segment: "department", model: projectModel, rec: newRecord, pContext: pContext });
                if (canSourceHeaderLocation(newRecord, pContext))
                    setSegmentationValueInRecord({ segment: "location", model: projectModel, rec: newRecord, pContext: pContext });
            }
        }
    }
    // An inline edit record holds only the edited fields, so its lines come from oldRecord; without it nothing proves the lines are free
    function canSourceHeaderLocation(newRecord, pContext) {
        if (!pContext || pContext.type !== pContext.UserEventType.XEDIT)
            return !hasCommittedLine(newRecord);
        var savedRecord = pContext.oldRecord;
        return !!savedRecord && !hasCommittedLine(savedRecord);
    }
    var committedLineQuantityFields = [
        BCTransactionModel_1.Transaction.lineFields.quantityFulfilled,
        BCTransactionModel_1.Transaction.lineFields.quantityReceived,
        BCTransactionModel_1.Transaction.lineFields.quantityBilled,
    ];
    // NetSuite rejects a Location change on a line with fulfilled, received or billed quantity; a header Location change cascades to the lines
    function isCommittedLine(newRecord, sublistId, line) {
        if (sublistId !== "item")
            return false;
        for (var i = 0; i < committedLineQuantityFields.length; ++i) {
            var quantity = null;
            try {
                quantity = newRecord.getSublistValue({ fieldId: committedLineQuantityFields[i], sublistId: sublistId, line: line });
            }
            catch (e) {
                continue; // field not present on this record type's item sublist
            }
            if (Number(quantity) > 0)
                return true;
        }
        return false;
    }
    function hasCommittedLine(newRecord) {
        var lineCount = getLineCount(newRecord, "item");
        for (var index = 0; index < lineCount; ++index) {
            if (isCommittedLine(newRecord, "item", index))
                return true;
        }
        return false;
    }
    function setSegmentationValueInRecord(params) {
        var model = params.model, segment = params.segment, rec = params.rec, sublistId = params.sublistId, line = params.line, pContext = params.pContext;
        var currentSegmentValue = null;
        if (sublistId && !isNaN(line))
            currentSegmentValue = rec.getSublistValue({ fieldId: segment, sublistId: sublistId, line: line });
        else
            currentSegmentValue = rec.getValue({ fieldId: segment });
        var wasExplicitlyCleared = false;
        if (pContext && pContext.oldRecord && pContext.type !== pContext.UserEventType.CREATE) {
            var oldValue = null;
            if (sublistId && !isNaN(line))
                oldValue = pContext.oldRecord.getSublistValue({ fieldId: segment, sublistId: sublistId, line: line });
            else
                oldValue = pContext.oldRecord.getValue({ fieldId: segment });
            wasExplicitlyCleared = (oldValue !== null && currentSegmentValue === null);
        }
        if (model[segment] && !currentSegmentValue && !wasExplicitlyCleared) {
            if (!model.filteredBy || model.valueIsInFilteredBy(segment, model[segment].value)) {
                if (sublistId)
                    rec.setSublistValue({ fieldId: segment, value: model[segment].value, sublistId: sublistId, line: line });
                else
                    rec.setValue({ fieldId: segment, value: model[segment].value });
                return true;
            }
        }
        return false;
    }
});
