/**
 * @NApiVersion 2.1
 * @NScriptType UserEventScript
 * @NModuleScope SameAccount
 * @contact sales@bluecollar.cloud
 *
 * Copyright (C) 2023 BlueCollar Cloud Solutions
 * All rights reserved
 */
var __decorate = (this && this.__decorate) || function (decorators, target, key, desc) {
    var c = arguments.length, r = c < 3 ? target : desc === null ? desc = Object.getOwnPropertyDescriptor(target, key) : desc, d;
    if (typeof Reflect === "object" && typeof Reflect.decorate === "function") r = Reflect.decorate(decorators, target, key, desc);
    else for (var i = decorators.length - 1; i >= 0; i--) if (d = decorators[i]) r = (c < 3 ? d(r) : c > 3 ? d(target, key, r) : d(target, key)) || r;
    return c > 3 && r && Object.defineProperty(target, key, r), r;
};
define(["require", "exports", "N/log", "N/url", "N/runtime", "../BCBudgetServices/BCAppInjectorService", "../BCDecorators/BCAuthDecorator", "../BCBudgetModels/BCGlobalPermissions", "../BCBudgetModels/BCProjectItem", "../BCBudgetModels/BCSubcontractToolSuitelet", "../BCErrorCommons/BCErrorCommons"], function (require, exports, log, url, runtime, BCAppInjectorService_1, BCAuthDecorator_1, BCGlobalPermissions_1, BCProjectItem_1, BCSubcontractToolSuitelet_1, BCErrorCommons_1) {
    Object.defineProperty(exports, "__esModule", { value: true });
    exports.beforeLoad = exports.SUBCONTRACTS_TAB_LABELS = exports.SUBCONTRACT_BILLING_DEFAULT_LABEL = exports.SUBCONTRACT_BILLING_LABEL_KEY = exports.SUBCONTRACT_BILLING_FIELD_ID = exports.SUBCONTRACT_BILLING_TAB_ID = void 0;
    exports.SUBCONTRACT_BILLING_TAB_ID = "custpage_bc_subc_billing_tab";
    exports.SUBCONTRACT_BILLING_FIELD_ID = "custpage_bc_subc_billing_html";
    exports.SUBCONTRACT_BILLING_LABEL_KEY = "label.subcontract_billing";
    exports.SUBCONTRACT_BILLING_DEFAULT_LABEL = "Subcontract Billing";
    /** Labels of the Subcontracts subtab, which the Subcontract Billing tab is placed in front of. */
    exports.SUBCONTRACTS_TAB_LABELS = ["Subcontracts", "Sous-traitances"];
    /** BCTranslationService returns the key itself when it cannot be resolved, which must never reach the tab label. */
    function resolveSubcontractBillingLabel() {
        var label = BCErrorCommons_1.BCErrorCommons.translate(exports.SUBCONTRACT_BILLING_LABEL_KEY);
        return (!label || label === exports.SUBCONTRACT_BILLING_LABEL_KEY) ? exports.SUBCONTRACT_BILLING_DEFAULT_LABEL : label;
    }
    function handleError(pContext, lastFieldUsed, error) {
        if ((0, BCAuthDecorator_1.isUnauthorizedError)(error)) {
            log.audit("UI not rendered, missing permission", "".concat(lastFieldUsed, ": ").concat(error.message));
        }
        else {
            log.error("Error", error.message);
            log.error("Stack", JSON.stringify(error));
        }
        try {
            pContext.newRecord.setValue({ fieldId: lastFieldUsed, value: "<b style=\"font-size: 14px;\">".concat(error.message, "</b>") });
        }
        catch (setValueError) {
            log.error("Could not surface the error on the form", "Original error: ".concat(error, " - ").concat(lastFieldUsed, ": ").concat(setValueError.message));
        }
    }
    function registerApp(pContext, info, htmlFieldId, appInjectorSvc) {
        if (appInjectorSvc === void 0) { appInjectorSvc = null; }
        try {
            if (!appInjectorSvc)
                appInjectorSvc = new BCAppInjectorService_1.BCAppInjectorService();
            var appUrl = url.resolveScript(info);
            appInjectorSvc.injectApplication(pContext, htmlFieldId, appUrl);
        }
        catch (error) { /* empty */ }
    }
    function isSuiteletDeployed(info) {
        try {
            url.resolveScript(info);
            return true;
        }
        catch (error) {
            return false;
        }
    }
    var AppInjectorWithAuth = /** @class */ (function () {
        function AppInjectorWithAuth() {
        }
        AppInjectorWithAuth.injectBillingUI = function (pContext, info, htmlFieldId, appInjectorSvc) {
            if (appInjectorSvc === void 0) { appInjectorSvc = null; }
            if (!appInjectorSvc)
                appInjectorSvc = new BCAppInjectorService_1.BCAppInjectorService();
            registerApp(pContext, info, htmlFieldId, appInjectorSvc);
        };
        AppInjectorWithAuth.injectBudgetUI = function (pContext, info, htmlFieldId, appInjectorSvc) {
            if (appInjectorSvc === void 0) { appInjectorSvc = null; }
            if (!appInjectorSvc)
                appInjectorSvc = new BCAppInjectorService_1.BCAppInjectorService();
            registerApp(pContext, info, htmlFieldId, appInjectorSvc);
        };
        AppInjectorWithAuth.injectContractUI = function (pContext, info, htmlFieldId, appInjectorSvc) {
            if (appInjectorSvc === void 0) { appInjectorSvc = null; }
            if (!appInjectorSvc)
                appInjectorSvc = new BCAppInjectorService_1.BCAppInjectorService();
            registerApp(pContext, info, htmlFieldId, appInjectorSvc);
        };
        AppInjectorWithAuth.injectSubcontractsUI = function (pContext, info, htmlFieldId, appInjectorSvc) {
            if (appInjectorSvc === void 0) { appInjectorSvc = null; }
            if (!appInjectorSvc)
                appInjectorSvc = new BCAppInjectorService_1.BCAppInjectorService();
            registerApp(pContext, info, htmlFieldId, appInjectorSvc);
        };
        AppInjectorWithAuth.injectSubcontractBillingUI = function (pContext, info, appInjectorSvc) {
            if (appInjectorSvc === void 0) { appInjectorSvc = null; }
            if (!appInjectorSvc)
                appInjectorSvc = new BCAppInjectorService_1.BCAppInjectorService();
            appInjectorSvc.injectApplicationOnNewTab(pContext, {
                tabId: exports.SUBCONTRACT_BILLING_TAB_ID,
                tabLabel: resolveSubcontractBillingLabel(),
                fieldId: exports.SUBCONTRACT_BILLING_FIELD_ID,
                url: url.resolveScript(info),
                nextTabLabels: exports.SUBCONTRACTS_TAB_LABELS
            });
        };
        /** @auth checks a single application, while the Project Management app is opened by viewers of either Submittals or RFIs. */
        AppInjectorWithAuth.injectProjectManagementUI = function (pContext, info, htmlFieldId) {
            // existing ACP accounts get this script before the field, and accounts without the module lack the Suitelet
            var htmlField = pContext.form ? pContext.form.getField({ id: htmlFieldId }) : null;
            if (!htmlField || !isSuiteletDeployed(info))
                return;
            try {
                AppInjectorWithAuth.injectSubmittalsProjectManagementUI(pContext, info, htmlFieldId);
            }
            catch (submittalsError) {
                if (!(0, BCAuthDecorator_1.isUnauthorizedError)(submittalsError))
                    throw submittalsError;
                try {
                    AppInjectorWithAuth.injectRfisProjectManagementUI(pContext, info, htmlFieldId);
                }
                catch (rfisError) {
                    if (!(0, BCAuthDecorator_1.isUnauthorizedError)(rfisError))
                        throw rfisError;
                    throw new Error("".concat(submittalsError.message, " ").concat(rfisError.message));
                }
            }
        };
        AppInjectorWithAuth.injectSubmittalsProjectManagementUI = function (pContext, info, htmlFieldId, appInjectorSvc) {
            if (appInjectorSvc === void 0) { appInjectorSvc = null; }
            if (!appInjectorSvc)
                appInjectorSvc = new BCAppInjectorService_1.BCAppInjectorService();
            registerApp(pContext, info, htmlFieldId, appInjectorSvc);
        };
        AppInjectorWithAuth.injectRfisProjectManagementUI = function (pContext, info, htmlFieldId, appInjectorSvc) {
            if (appInjectorSvc === void 0) { appInjectorSvc = null; }
            if (!appInjectorSvc)
                appInjectorSvc = new BCAppInjectorService_1.BCAppInjectorService();
            registerApp(pContext, info, htmlFieldId, appInjectorSvc);
        };
        AppInjectorWithAuth.injectProjectWIPReportUI = function (pContext, info, htmlFieldId, appInjectorSvc) {
            if (appInjectorSvc === void 0) { appInjectorSvc = null; }
            if (!appInjectorSvc)
                appInjectorSvc = new BCAppInjectorService_1.BCAppInjectorService();
            registerApp(pContext, info, htmlFieldId, appInjectorSvc);
        };
        AppInjectorWithAuth.injectChangeRequestListUI = function (pContext, info, htmlFieldId, appInjectorSvc) {
            if (appInjectorSvc === void 0) { appInjectorSvc = null; }
            if (!appInjectorSvc)
                appInjectorSvc = new BCAppInjectorService_1.BCAppInjectorService();
            registerApp(pContext, info, htmlFieldId, appInjectorSvc);
        };
        AppInjectorWithAuth.injectMaterialsUI = function (pContext, info, htmlFieldId, appInjectorSvc) {
            if (appInjectorSvc === void 0) { appInjectorSvc = null; }
            if (!appInjectorSvc)
                appInjectorSvc = new BCAppInjectorService_1.BCAppInjectorService();
            registerApp(pContext, info, htmlFieldId, appInjectorSvc);
        };
        AppInjectorWithAuth.injectFinancialForecastUI = function (pContext, info, htmlFieldId, appInjectorSvc) {
            if (appInjectorSvc === void 0) { appInjectorSvc = null; }
            if (!appInjectorSvc)
                appInjectorSvc = new BCAppInjectorService_1.BCAppInjectorService();
            registerApp(pContext, info, htmlFieldId, appInjectorSvc);
        };
        __decorate([
            (0, BCAuthDecorator_1.auth)(BCGlobalPermissions_1.BCApplications.BILLING, BCGlobalPermissions_1.BCActions.BILLING_VIEW_BILLING, [BCGlobalPermissions_1.BCPermissions.VIEW, BCGlobalPermissions_1.BCPermissions.FULL])
        ], AppInjectorWithAuth, "injectBillingUI", null);
        __decorate([
            (0, BCAuthDecorator_1.auth)(BCGlobalPermissions_1.BCApplications.BUDGET, BCGlobalPermissions_1.BCActions.BUDGET_VIEW_BUDGET, [BCGlobalPermissions_1.BCPermissions.VIEW, BCGlobalPermissions_1.BCPermissions.EDIT, BCGlobalPermissions_1.BCPermissions.FULL])
        ], AppInjectorWithAuth, "injectBudgetUI", null);
        __decorate([
            (0, BCAuthDecorator_1.auth)(BCGlobalPermissions_1.BCApplications.CONTRACT, BCGlobalPermissions_1.BCActions.CONTRACT_VIEW_CONTRACT, [BCGlobalPermissions_1.BCPermissions.VIEW, BCGlobalPermissions_1.BCPermissions.EDIT])
        ], AppInjectorWithAuth, "injectContractUI", null);
        __decorate([
            (0, BCAuthDecorator_1.auth)(BCGlobalPermissions_1.BCApplications.SUBCONTRACTS, BCGlobalPermissions_1.BCActions.SUBCONTRACT_VIEW_SUBCONTRACTS, [BCGlobalPermissions_1.BCPermissions.VIEW, BCGlobalPermissions_1.BCPermissions.EDIT])
        ], AppInjectorWithAuth, "injectSubcontractsUI", null);
        __decorate([
            (0, BCAuthDecorator_1.auth)(BCGlobalPermissions_1.BCApplications.SUBCONTRACTS_BILLING, BCGlobalPermissions_1.BCActions.SUBCONTRACTS_BILLING_VIEW, [BCGlobalPermissions_1.BCPermissions.VIEW, BCGlobalPermissions_1.BCPermissions.FULL])
        ], AppInjectorWithAuth, "injectSubcontractBillingUI", null);
        __decorate([
            (0, BCAuthDecorator_1.auth)(BCGlobalPermissions_1.BCApplications.SUBMITTALS, BCGlobalPermissions_1.BCActions.SUBMITTALS_VIEW, [BCGlobalPermissions_1.BCPermissions.VIEW, BCGlobalPermissions_1.BCPermissions.EDIT, BCGlobalPermissions_1.BCPermissions.FULL])
        ], AppInjectorWithAuth, "injectSubmittalsProjectManagementUI", null);
        __decorate([
            (0, BCAuthDecorator_1.auth)(BCGlobalPermissions_1.BCApplications.RFIS, BCGlobalPermissions_1.BCActions.RFIS_VIEW, [BCGlobalPermissions_1.BCPermissions.VIEW, BCGlobalPermissions_1.BCPermissions.EDIT, BCGlobalPermissions_1.BCPermissions.FULL])
        ], AppInjectorWithAuth, "injectRfisProjectManagementUI", null);
        __decorate([
            (0, BCAuthDecorator_1.auth)(BCGlobalPermissions_1.BCApplications.WIP_REPORT, BCGlobalPermissions_1.BCActions.WIP_REPORT_VIEW_CONTRACTS, [BCGlobalPermissions_1.BCPermissions.VIEW, BCGlobalPermissions_1.BCPermissions.EDIT])
        ], AppInjectorWithAuth, "injectProjectWIPReportUI", null);
        __decorate([
            (0, BCAuthDecorator_1.auth)(BCGlobalPermissions_1.BCApplications.CHANGE_REQUEST_LIST, BCGlobalPermissions_1.BCActions.CHANGE_REQUEST_LIST_VIEW_LIST, [BCGlobalPermissions_1.BCPermissions.VIEW])
        ], AppInjectorWithAuth, "injectChangeRequestListUI", null);
        __decorate([
            (0, BCAuthDecorator_1.auth)(BCGlobalPermissions_1.BCApplications.MATERIALS, BCGlobalPermissions_1.BCActions.MATERIALS_VIEW_LIST, [BCGlobalPermissions_1.BCPermissions.VIEW, BCGlobalPermissions_1.BCPermissions.FULL])
        ], AppInjectorWithAuth, "injectMaterialsUI", null);
        __decorate([
            (0, BCAuthDecorator_1.auth)(BCGlobalPermissions_1.BCApplications.FINANCIAL_FORECAST, BCGlobalPermissions_1.BCActions.FINANCIAL_FORECAST, [BCGlobalPermissions_1.BCPermissions.VIEW, BCGlobalPermissions_1.BCPermissions.FULL])
        ], AppInjectorWithAuth, "injectFinancialForecastUI", null);
        return AppInjectorWithAuth;
    }());
    function beforeLoad(pContext) {
        var _a;
        var lastFieldUsed = null;
        if (pContext.type !== pContext.UserEventType.CREATE && pContext.type !== pContext.UserEventType.COPY) {
            // Financial UI
            lastFieldUsed = "custrecordbc_proj_financial_source";
            var params = { "project_id": pContext.newRecord.id.toString() };
            try {
                AppInjectorWithAuth.injectBudgetUI(pContext, { scriptId: "customscript_bc_report_tool_r", deploymentId: "customdeploy_bcp_financial_router_d", params: params }, lastFieldUsed);
            }
            catch (error) {
                handleError(pContext, lastFieldUsed, error);
            }
            // Billing UI
            lastFieldUsed = "custrecord_bc_proj_billing_source";
            try {
                AppInjectorWithAuth.injectBillingUI(pContext, { scriptId: "customscript_bc_billing_tool_r", deploymentId: "customdeploy_bc_billing_tool_r_d", params: params }, lastFieldUsed);
            }
            catch (error) {
                handleError(pContext, lastFieldUsed, error);
            }
            // Change Request UI
            lastFieldUsed = "custrecord_bc_ch_req_list_html";
            try {
                AppInjectorWithAuth.injectChangeRequestListUI(pContext, { scriptId: "customscript_bc_change_req_ui", deploymentId: "customdeploy_bc_change_req_ui_d", params: params }, lastFieldUsed);
            }
            catch (error) {
                handleError(pContext, lastFieldUsed, error);
            }
            // Scheduling UI
            registerApp(pContext, { scriptId: "customscript_bcp_scheduling_router", deploymentId: "customdeploy_bcp_scheduling_router_d", params: params }, "custrecord_bc_proj_scheduling_source");
            // Project Management UI
            lastFieldUsed = "custrecord_bc_pm_source";
            try {
                AppInjectorWithAuth.injectProjectManagementUI(pContext, { scriptId: "customscript_bc_proj_mgmt_tool", deploymentId: "customdeploy_bc_proj_mgmt_tool", params: params }, lastFieldUsed);
            }
            catch (error) {
                handleError(pContext, lastFieldUsed, error);
            }
            // Materials Requisition
            lastFieldUsed = "custrecord_bc_material_req_html";
            try {
                AppInjectorWithAuth.injectMaterialsUI(pContext, { scriptId: "customscript_bc_mat_req_router", deploymentId: "customdeploy_bc_mat_req_router_d", params: params }, lastFieldUsed);
            }
            catch (error) {
                handleError(pContext, lastFieldUsed, error);
            }
            // Project WIP Report UI
            lastFieldUsed = "custrecord_bc_revenue_html_ui";
            try {
                AppInjectorWithAuth.injectProjectWIPReportUI(pContext, { scriptId: "customscript_bc_wip_report_ui", deploymentId: "customdeploy_bc_wip_report_ui", params: params }, lastFieldUsed);
            }
            catch (error) {
                handleError(pContext, lastFieldUsed, error);
            }
            // Contract UI
            lastFieldUsed = "custrecord_bc_contract_html";
            try {
                AppInjectorWithAuth.injectContractUI(pContext, { scriptId: "customscript_bc_contract_ui", deploymentId: "customdeploy_bc_contract_ui_d", params: params }, lastFieldUsed);
            }
            catch (error) {
                handleError(pContext, lastFieldUsed, error);
            }
            // Subcontract list UI
            lastFieldUsed = "custrecord_bc_subcontract_list_html";
            try {
                AppInjectorWithAuth.injectSubcontractsUI(pContext, { scriptId: "customscript_bc_subcontract_list_tool", deploymentId: "customdeploy_bc_subcontract_list_tool_d", params: params }, lastFieldUsed);
            }
            catch (error) {
                handleError(pContext, lastFieldUsed, error);
            }
            // Subcontract Billing UI, on a tab only rendered on the UI for users allowed to view Subcontract Billing
            if (runtime.executionContext === runtime.ContextType.USER_INTERFACE) {
                try {
                    var subcontractBillingSuitelet = new BCSubcontractToolSuitelet_1.BCSubcontractToolSuitelet();
                    var subsidiaryId = pContext.newRecord.getValue(BCProjectItem_1.BCProjectItem.fields.subsidiary);
                    var subcontractBillingParams = { "project_id": params.project_id };
                    if (subsidiaryId)
                        subcontractBillingParams["subsidiary_id"] = String(subsidiaryId);
                    AppInjectorWithAuth.injectSubcontractBillingUI(pContext, { scriptId: subcontractBillingSuitelet.scriptId, deploymentId: subcontractBillingSuitelet.deploymentId, params: subcontractBillingParams });
                }
                catch (error) {
                    if ((0, BCAuthDecorator_1.isUnauthorizedError)(error))
                        log.debug("Subcontract Billing tab not rendered", error.message);
                    else {
                        log.error("Error", error.message);
                        log.error("Stack", JSON.stringify(error));
                    }
                }
            }
            // Visualization UI
            registerApp(pContext, { scriptId: "customscript_bc_visualization_ui", deploymentId: "customdeploy_bc_visualization_ui", params: params }, "custrecord_bc_proj_visualization_source");
            // Project Status Panel UI
            registerApp(pContext, { scriptId: "customscript_bc_proj_stat_panel_ui", deploymentId: "customdeploy_bc_proj_stat_panel_ui_d", params: params }, "custrecord_bc_proj_status_panel_html");
            // Financial Forecast UI
            lastFieldUsed = "custrecord_bc_fincancl_frcst_tool_html";
            // Get project manager to be sent to the UI
            var projectManagerId = (_a = pContext.newRecord.getValue(BCProjectItem_1.BCProjectItem.fields.projectManager)) === null || _a === void 0 ? void 0 : _a.toString();
            if (projectManagerId) {
                params["employee_id"] = projectManagerId;
            }
            try {
                AppInjectorWithAuth.injectFinancialForecastUI(pContext, { scriptId: "customscript_bc_fincancl_frcst_tool", deploymentId: "customdeploy_bc_fincancl_frcst_tool_d", params: params }, lastFieldUsed);
            }
            catch (error) {
                handleError(pContext, lastFieldUsed, error);
            }
        }
    }
    exports.beforeLoad = beforeLoad;
});
