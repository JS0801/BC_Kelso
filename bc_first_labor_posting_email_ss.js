/**
 * @NApiVersion 2.1
 * @NScriptType ScheduledScript
 */
define(['N/query', 'N/email', 'N/runtime', 'N/url', 'N/log', 'N/search', 'N/format'],
    (query, email, runtime, url, log, search, format) => {

        const CLASS_DESCRIPTIONS = {
            'DATH': 'Data Helper',
            'SERT': 'Service Technician',
            'APP4': 'Apprentice Fourth Year',
            'DATT': 'Data Technician',
            'ELEC': 'Electrician'
        };

        const getClassDescription = (classCode) => {
            if (!classCode) return '';
            const cleanCode = String(classCode).trim().toUpperCase();
            return CLASS_DESCRIPTIONS[cleanCode] || cleanCode;
        };

        const getSundayOfWeek = (d) => {
            const day = d.getDay();
            const sunday = new Date(d);
            sunday.setDate(d.getDate() + ((7 - day) % 7));
            return sunday;
        };

        const parseHours = (val) => {
            if (!val) return 0;
            if (typeof val === 'number') return val;
            val = String(val).trim();
            if (val.indexOf(':') !== -1) {
                const parts = val.split(':');
                const h = parseFloat(parts[0]) || 0;
                const m = parseFloat(parts[1]) || 0;
                return h + (m / 60);
            }
            const num = parseFloat(val);
            return isNaN(num) ? 0 : num;
        };

        const execute = (context) => {
            try {
                const scriptObj = runtime.getCurrentScript();

                // 1. Retrieve configuration parameters
                const emailAuthor = scriptObj.getParameter({ name: 'custscript_email_author' });
                let recipientEmail = scriptObj.getParameter({ name: 'custscript_receipt_email' });
                const subsidiaryId = scriptObj.getParameter({ name: 'custscript_pro_subsidiary_' }) || '23';
                const ntoFieldId = scriptObj.getParameter({ name: 'custscript_nto_field_id' }) || 'custrecord1405';
                const ntoDateFieldId = scriptObj.getParameter({ name: 'custscript_nto_date_field_id' }) || 'custrecord_bc_nto_date';
                const pmFieldId = scriptObj.getParameter({ name: 'custscript_project_manager_field_id' }) || 'custrecord_bc_proj_manager';
                const classFieldId = scriptObj.getParameter({ name: 'custscript_class_field_id' }) || 'custentity_bc_tm_billing_class_emp';
                const costCodeFieldId = scriptObj.getParameter({ name: 'custscript_cost_code_field_id' }) || 'line.cseg_bc_cost_code';

                // Dynamic safety formatting to guarantee timesheet column search path
                let costCodeField = costCodeFieldId;
                if (costCodeField && !costCodeField.startsWith('line.')) {
                    costCodeField = 'line.' + costCodeField;
                }

                if (!emailAuthor) {
                    log.error('Missing Configuration', 'Please configure the Email Author script parameter (custscript_bc_flp_author).');
                    return;
                }

                if (!recipientEmail) {
                    recipientEmail = 'NTO@APG.COMPANY';
                }

                log.audit('First Labor Posting SS Started', {
                    author: emailAuthor,
                    recipient: recipientEmail,
                    subsidiary: subsidiaryId
                });

                // 2. Query projects that have positive actual costs posted to labor GL accounts (SuiteQL)
                const laborProjectsQuery = `
                    SELECT DISTINCT tl.cseg_bc_project AS project_id
                    FROM transactionline tl
                    INNER JOIN transaction t ON t.id = tl.transaction
                    INNER JOIN account acct ON acct.id = tl.expenseaccount
                    INNER JOIN customrecord_cseg_bc_project proj ON proj.id = tl.cseg_bc_project
                    WHERE t.posting = 'T'
                      AND tl.cseg_bc_project = 66594
                      AND proj.custrecord_bc_proj_subsidiary = ${subsidiaryId}
                      AND (acct.custrecord_bc_acc_avail_budget = 'T' OR acct.custrecord_bc_acc_keep_hist_report = 'T')
                      AND (LOWER(acct.fullname) LIKE '%labor%' OR LOWER(acct.description) LIKE '%labor%')
                      AND tl.netamount > 0
                `;

              // AND tl.cseg_bc_project IS NOT NULL

                log.debug('Running labor projects SuiteQL');
                const queryResults = query.runSuiteQL({ query: laborProjectsQuery }).asMappedResults();
                const projectIdsWithLabor = queryResults.map(row => row.project_id);
                log.audit('Projects with Labor Balance Count', projectIdsWithLabor.length);

                if (projectIdsWithLabor.length === 0) {
                    log.audit('No projects found with a labor balance. Exiting.');
                    return;
                }

                // 3. Search timebill records matching NTO conditions & projects with labor balances (Option A)
                const timebillFilters = [
                    ["line.cseg_bc_project", "noneof", "@NONE@"],
                    "AND",
                    [`line.cseg_bc_project.${ntoFieldId}`, "anyof", "1", "@NONE@"], // 1 = Yes, @NONE@ = Blank
                    "AND",
                    [`line.cseg_bc_project.${ntoDateFieldId}`, "isempty", ""],
                    "AND",
                    ["subsidiary", "anyof", subsidiaryId],
                    "AND",
                    ["line.cseg_bc_project", "anyof", projectIdsWithLabor]
                ];

                const timebillSearch = search.create({
                    type: "timebill",
                    filters: timebillFilters,
                    columns: [
                        search.createColumn({ name: "date", sort: search.Sort.DESC }),
                        search.createColumn({ name: "employee" }),
                        search.createColumn({ name: "hours" }),
                        search.createColumn({ name: "line.cseg_bc_project" }),
                        search.createColumn({ name: ntoFieldId, join: "line.cseg_bc_project" }),
                        search.createColumn({ name: ntoDateFieldId, join: "line.cseg_bc_project" }),
                        search.createColumn({ name: pmFieldId, join: "line.cseg_bc_project" }),
                        search.createColumn({ name: classFieldId, join: "employee" }),
                        search.createColumn({ name: costCodeField })
                    ]
                });

                const projectData = {};
                const searchResults = timebillSearch.run().getRange({ start: 0, end: 1000 }) || [];
                log.audit('Timebill rows found', searchResults.length);

                if (searchResults.length === 0) {
                    log.audit('No timebill records found matching criteria.');
                    return;
                }

                // Group search results by project
                searchResults.forEach(result => {
                    const projectId = result.getValue({ name: "line.cseg_bc_project" });
                    const projectName = result.getText({ name: "line.cseg_bc_project" });

                    if (!projectId) return;

                    if (!projectData[projectId]) {
                        projectData[projectId] = {
                            projectName: projectName,
                            pmText: result.getText({ name: pmFieldId, join: "line.cseg_bc_project" }) || 'N/A',
                            pmValue: result.getValue({ name: pmFieldId, join: "line.cseg_bc_project" }) || '',
                            maxDate: null,
                            lines: []
                        };
                    }

                    const workDateStr = result.getValue({ name: "date" });
                    let workDate = null;
                    if (workDateStr) {
                        try {
                            workDate = format.parse({ value: workDateStr, type: format.Type.DATE });
                        } catch (err) {
                            log.error(`Error parsing date: ${workDateStr}`, err);
                        }
                    }

                    if (workDate) {
                        if (!projectData[projectId].maxDate || workDate > projectData[projectId].maxDate) {
                            projectData[projectId].maxDate = workDate;
                        }
                    }

                    const classCode = result.getValue({ name: classFieldId, join: "employee" }) || '';
                    const classText = result.getText({ name: classFieldId, join: "employee" }) || '';

                    const phase = result.getText({ name: costCodeField }) || result.getValue({ name: costCodeField }) || '';

                    projectData[projectId].lines.push({
                        employeeName: result.getText({ name: "employee" }),
                        phase: phase,
                        workDateStr: workDateStr,
                        hours: parseHours(result.getValue({ name: "hours" })),
                        classCode: classText || classCode,
                        classDesc: ''
                    });
                });

                // 4. Construct and Send Email for each project
                Object.keys(projectData).forEach(projectId => {
                    const proj = projectData[projectId];

                    if (!proj.maxDate) {
                        log.warn('No valid date found', `Skipping project ${proj.projectName} (ID: ${projectId}) as it has no valid dates.`);
                        return;
                    }

                    // Calculate payroll Sunday ending date
                    const prEndingDate = getSundayOfWeek(proj.maxDate);
                    const prEndingDateStr = format.format({ value: prEndingDate, type: format.Type.DATE });

                    // Generate HTML Table Rows
                    let rowsHtml = '';
                    proj.lines.forEach(line => {
                        rowsHtml += '<tr>';
                        rowsHtml += `<td style="border: 1px solid #cccccc; padding: 8px;">${line.employeeName}</td>`;
                        rowsHtml += `<td style="border: 1px solid #cccccc; padding: 8px; text-align: center;">${line.phase}</td>`;
                        rowsHtml += `<td style="border: 1px solid #cccccc; padding: 8px; text-align: center;">${line.workDateStr}</td>`;
                        rowsHtml += `<td style="border: 1px solid #cccccc; padding: 8px; text-align: right;">${Number(line.hours).toFixed(2)}</td>`;
                        rowsHtml += `<td style="border: 1px solid #cccccc; padding: 8px; text-align: center;">${line.classCode}</td>`;
                        rowsHtml += `<td style="border: 1px solid #cccccc; padding: 8px;">${line.classDesc}</td>`;
                        rowsHtml += '</tr>';
                    });

                    // PM Formatting (e.g. "30 - Justin Graber")
                    let pmDisplay = proj.pmText;
                    if (proj.pmValue && proj.pmValue !== proj.pmText && isNaN(proj.pmText)) {
                        pmDisplay = `${proj.pmValue} - ${proj.pmText}`;
                    }

                    const emailBody = `
                        <div style="font-family: Arial, sans-serif; color: #333333; line-height: 1.5; max-width: 800px; margin: 0 auto; border: 1px solid #dddddd; padding: 25px; border-radius: 6px; background-color: #ffffff;">
                            <h2 style="color: #0E2841; border-bottom: 2px solid #0E2841; padding-bottom: 8px; margin-top: 0;">First Labor Posting</h2>
                            <p style="font-size: 14px;">First Labor has been posted for PR Ending: <strong>${prEndingDateStr}</strong></p>
                            
                            <table style="width: 100%; border-collapse: collapse; margin-bottom: 20px; font-size: 14px;">
                                <tr>
                                    <td style="padding: 4px 0; width: 100px; font-weight: bold; color: #555555;">Job:</td>
                                    <td style="padding: 4px 0;">${proj.projectName}</td>
                                </tr>
                                <tr>
                                    <td style="padding: 4px 0; font-weight: bold; color: #555555;">Prime / PM:</td>
                                    <td style="padding: 4px 0;">${pmDisplay}</td>
                                </tr>
                            </table>

                            <p style="font-weight: bold; color: #0E2841; margin-bottom: 5px; font-size: 14px;">NTO Notes:</p>
                            <div style="border: 1px solid #dddddd; padding: 12px; border-radius: 4px; background-color: #fcfcfc; min-height: 30px; margin-bottom: 20px; color: #777777; font-size: 13px; font-style: italic;">
                                &nbsp;
                            </div>

                            <table style="width: 100%; border-collapse: collapse; font-size: 13px; border: 1px solid #dddddd;">
                                <thead>
                                    <tr style="background-color: #f2f2f2; border-bottom: 2px solid #dddddd;">
                                        <th style="border: 1px solid #dddddd; padding: 10px; text-align: left; font-weight: bold; color: #333333;">FullName</th>
                                        <th style="border: 1px solid #dddddd; padding: 10px; text-align: center; font-weight: bold; color: #333333; width: 80px;">Cost Code</th>
                                        <th style="border: 1px solid #dddddd; padding: 10px; text-align: center; font-weight: bold; color: #333333; width: 100px;">WorkDate</th>
                                        <th style="border: 1px solid #dddddd; padding: 10px; text-align: right; font-weight: bold; color: #333333; width: 80px;">Hours</th>
                                        <th style="border: 1px solid #dddddd; padding: 10px; text-align: center; font-weight: bold; color: #333333; width: 80px;">Class</th>
                                        <th style="border: 1px solid #dddddd; padding: 10px; text-align: left; font-weight: bold; color: #333333;">ClassDesc</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    ${rowsHtml}
                                </tbody>
                            </table>

                            <p style="font-size: 11px; color: #888888; margin-top: 35px; border-top: 1px solid #eeeeee; padding-top: 10px;">
                                This is an automated email alert from the NetSuite Project First Labor Posting Email script.
                            </p>
                        </div>
                    `;

                    const subject = `First Labor Posting - ${proj.projectName}`;

                    email.send({
                        author: emailAuthor,
                        recipients: recipientEmail,
                        subject: subject,
                        body: emailBody
                    });

                    log.audit('Email Sent Successfully', `Project: ${proj.projectName}, Recipient: ${recipientEmail}`);
                });

            } catch (e) {
                log.error('Error in Scheduled Script Execution', e);
            }
        };

        return { execute };
    });
