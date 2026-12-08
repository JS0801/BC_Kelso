/**
 * @NApiVersion 2.1
 * @NScriptType Suitelet
 */
define(['N/record', 'N/render', 'N/search', 'N/file', 'N/xml', 'N/url'], (record, render, search, file, xml, nsUrl) => {

  const TEMP_FOLDER = '72106';

  // ---------------- Subsidiary 40 (NTD Mechanical) work order package ----------------
  const NTD = {
    SUBSIDIARY: 40,
    // XML templates are loaded from File Cabinet: SuiteScripts > NTD XML FILES.
    // The folder and logo are looked up by name because their internal IDs differ
    // between sandbox and production. TEMPLATE_FOLDER is filled in per request.
    TEMPLATE_FOLDER_NAME: 'NTD XML FILES',
    TEMPLATE_FOLDER: null,
    LOGO_FILE_NAME: 'NTD-Emblem-Logo.png', // printed on every page as ${ntd.logoUrl}
    TPL_MAIN: 'ntd_wo_1_workorder_a1_a2.xml',   // Work Order, A-1, A-2
    TPL_A3: 'ntd_wo_2_exhibit_a3.xml',          // List of Contract Documents
    TPL_A4: 'ntd_wo_3_exhibit_a4.xml',          // Special Conditions, Inclusions and Exclusions
    // Exhibit page + document field. The page prints only when the field holds a PDF.
    DOC_EXHIBITS: [
      { label: 'A5', template: 'ntd_wo_4_exhibit_a5.xml', field: 'custbody_bc_progress_schedule' },
      { label: 'A6', template: 'ntd_wo_5_exhibit_a6.xml', field: 'custbody_mwbe_dev_program' },
      { label: 'A7', template: 'ntd_wo_6_exhibit_a7.xml', field: 'custbody_other_required_docs' }
    ],
    // BC Project Address types (custrecord_bc_address_type)
    ADDR_TYPE_PROJECT: '1',
    ADDR_TYPE_OWNER: '2',
    KEEP_TEMP_FILES: false // true = leave the generated PDFs in the folder (for debugging)
  };

  const onRequest = (context) => {
    const tempIds = []; // temp files created by THIS request (cleaned up in finally)
    try {
      const poId = context.request.parameters.poId;
      log.debug('poId', poId);
      const projId = context.request.parameters.projId;

      var currRec = record.load({
        type: record.Type.PURCHASE_ORDER,
        id: poId
      });

      // Use the URL parameter if passed, otherwise fall back to the PO's own subsidiary
      const subId = context.request.parameters.subsidiary || currRec.getValue('subsidiary');
      var total = currRec.getValue('total');
      log.debug('Print settings', { subId: subId, total: total });

      const obj = getProjectData(projId, currRec, total);

      // ---------------- Subsidiary 40: multi-part work order package ----------------
      if (subId == NTD.SUBSIDIARY) {
        const subRec = record.load({ type: 'subsidiary', id: subId });

        // Always sourced from the PO's own BC Project (cseg_bc_project)
        const ntdData = getNtdData(currRec.getValue('cseg_bc_project'));
        // Subsidiary address with Attention right after the company name
        ntdData.companyAddress = getCompanyAddress(subRec);

        NTD.TEMPLATE_FOLDER = findTemplateFolderId(NTD.TEMPLATE_FOLDER_NAME);
        ntdData.logoUrl = getLogoUrl(NTD.LOGO_FILE_NAME, NTD.TEMPLATE_FOLDER);

        const merged = buildNtdPackage({
          poId: poId,
          currRec: currRec,
          subRec: subRec,
          projData: obj,
          ntdData: ntdData,
          stamp: Date.now(),
          tempIds: tempIds,
          templates: getTemplateFiles(NTD.TEMPLATE_FOLDER) // { fileName: fileId }
        });
        merged.name = 'WorkOrder_' + (currRec.getValue('tranid') || poId) + '.pdf';
        return context.response.writeFile({ file: merged, isInline: true });
      }

      // ---------------- All other subsidiaries: cover page + body ----------------
      const subRec13 = record.load({ type: 'subsidiary', id: 13 });
      // Subsidiary address with Attention right after the company name
      obj.companyAddress = getCompanyAddress(subRec13);

      const renderer = render.create();
      if (subId == 13) {
        if (total > 50000) {
          renderer.setTemplateByScriptId('CUSTTMPL_BC_CONTRACT_PURCHASE_PDFHTML_TEMPLATE');
        } else {
          renderer.setTemplateByScriptId('CUSTTMPL_BC_CONTRACT_PURCHASE_SHORT_PDFHTML');
        }
      } else {
        renderer.setTemplateByScriptId('CUSTTMPL_682_6962009_SB2_433');
      }
      renderer.addRecord('record', currRec);
      renderer.addRecord('subsidiary', subRec13);
      renderer.addCustomDataSource({ format: render.DataSource.OBJECT, alias: 'proj', data: obj });

      var tpl = ['<?xml version="1.0"?>', '<pdfset>'];
      const coverPage = renderCoverPage(currRec);
      tpl.push("<pdf src='" + coverPage + "'/>");

      const pdfFile = renderer.renderAsPdf();
      pdfFile.name = "subContractBody.pdf";
      pdfFile.folder = TEMP_FOLDER;
      pdfFile.isOnline = true;
      const fileId = pdfFile.save();
      let rec_pdf = file.load({ id: fileId });
      const fileUrl = xml.escape({ xmlText: rec_pdf.url });
      tpl.push("<pdf src='" + fileUrl + "'/>");
      tpl.push("</pdfset>");
      log.debug("GET TPL", tpl);

      const pdfFile_merged = render.xmlToPdf({
        xmlString: tpl.join('\n')
      });
      deleteTempFiles(TEMP_FOLDER);
      return context.response.writeFile({ file: pdfFile_merged, isInline: true });

    } catch (e) {
      log.error('Print PO Suitelet error', e);
      context.response.write('Error generating PDF: ' + e.message);
    } finally {
      if (!NTD.KEEP_TEMP_FILES) deleteFilesById(tempIds);
    }
  };

  // =====================================================================
  //  Subsidiary 40 package
  //    1. Work Order, A-1, A-2                      always
  //    2. A-3 + PDFs attached to the PO             only if the PO has attached PDFs
  //    3. A-4                                       always
  //    4. A-5 + custbody_bc_progress_schedule       only if the field holds a PDF
  //    5. A-6 + custbody_mwbe_dev_program           only if the field holds a PDF
  //    6. A-7 + custbody_other_required_docs        only if the field holds a PDF
  // =====================================================================
  function buildNtdPackage(ctx) {
    const parts = [];

    // 1. Main work order
    parts.push(renderTemplateToTemp(NTD.TPL_MAIN, 'main', ctx));

    // Document fields first, so the same files are not repeated in the A-3 attachments
    const fieldDocs = NTD.DOC_EXHIBITS.map((ex) => ({
      exhibit: ex,
      fileId: ctx.currRec.getValue(ex.field) || null
    }));
    const fieldDocIds = fieldDocs.map((d) => String(d.fileId)).filter((id) => id !== 'null');

    // 2. A-3 + attached PDFs
    const attachedUrls = [];
    getAttachedFileIds(ctx.poId)
      .filter((id) => fieldDocIds.indexOf(String(id)) === -1)
      .forEach((id, i) => {
        const url = copyPdfToTemp(id, 'att' + (i + 1), ctx);
        if (url) attachedUrls.push(url);
      });
    if (attachedUrls.length) {
      parts.push(renderTemplateToTemp(NTD.TPL_A3, 'A3', ctx));
      attachedUrls.forEach((u) => parts.push(u));
    }
    log.debug('A-3 attached PDFs', attachedUrls.length);

    // 3. A-4 always
    parts.push(renderTemplateToTemp(NTD.TPL_A4, 'A4', ctx));

    // 4-6. A-5 / A-6 / A-7 + their documents
    fieldDocs.forEach((d) => {
      if (!d.fileId) return;
      if (!ctx.templates[d.exhibit.template]) {
        log.error('Template missing in folder ' + NTD.TEMPLATE_FOLDER, d.exhibit.template + ' - exhibit skipped');
        return;
      }
      const docUrl = copyPdfToTemp(d.fileId, d.exhibit.label + '_doc', ctx);
      if (!docUrl) return; // not a PDF or unreadable -> skip the exhibit page too
      parts.push(renderTemplateToTemp(d.exhibit.template, d.exhibit.label, ctx));
      parts.push(docUrl);
    });

    const xmlString = ['<?xml version="1.0"?>', '<pdfset>']
      .concat(parts.map((u) => '<pdf src="' + u + '"/>'))
      .concat(['</pdfset>'])
      .join('\n');
    log.debug('NTD pdfset', xmlString);

    return render.xmlToPdf({ xmlString: xmlString });
  }

  // =====================================================================
  //  NTD data source ("ntd" in the templates)
  //    projNumber      BC Project > custrecord_bc_proj_number
  //    pmEmail         BC Project > Project Manager > Email
  //    projectAddress  first BC Project Address with custrecord_bc_address_type = 1
  //    ownerAddress    first BC Project Address with custrecord_bc_address_type = 2
  //    customerName    BC Project > Customer: name line of the default address,
  //                    else the addressee, else the company name
  //    customerAddress BC Project > Customer > Default Address, without the name line
  //    companyAddress  Subsidiary main address, Attention after the company name
  //                    (added in onRequest via getCompanyAddress)
  //  "First" = lowest internal ID of the address record.
  //  The first address line is only treated as a name when it matches a name that
  //  exists on the record (see splitNameLine). Otherwise the address is left whole.
  //  Values are raw strings; the templates escape them with ?html.
  // =====================================================================
  function getNtdData(bcProjectId) {
    const data = {
      projNumber: '', pmEmail: '', projectAddress: '',
      ownerAddress: '',
      customerName: '', customerAddress: '',
      companyAddress: ''
    };
    if (!bcProjectId) {
      log.audit('NTD data', 'PO has no BC Project - ntd fields left blank');
      return data;
    }

    const J = 'CUSTRECORD_BC_ADDRESS_PROJECT';
    let customerId = null;
    search.create({
      type: 'customrecord_cseg_bc_project',
      filters: [['internalid', 'anyof', bcProjectId]],
      columns: [
        search.createColumn({ name: 'email', join: 'CUSTRECORD_BC_PROJ_MANAGER' }),
        search.createColumn({ name: 'custrecord_bc_proj_customer' }),
        search.createColumn({ name: 'custrecord_bc_proj_number' }),
        search.createColumn({ name: 'internalid', join: J, sort: search.Sort.ASC }),
        search.createColumn({ name: 'custrecord_bc_address_type', join: J }),
        search.createColumn({ name: 'custrecord_bc_address_address', join: J })
      ]
    }).run().each((r) => {
      if (!customerId) customerId = r.getValue({ name: 'custrecord_bc_proj_customer' }) || null;
      if (!data.projNumber) data.projNumber = r.getValue({ name: 'custrecord_bc_proj_number' }) || '';
      if (!data.pmEmail) {
        data.pmEmail = r.getValue({ name: 'email', join: 'CUSTRECORD_BC_PROJ_MANAGER' }) || '';
      }
      const type = String(r.getValue({ name: 'custrecord_bc_address_type', join: J }) || '');
      const addr = r.getValue({ name: 'custrecord_bc_address_address', join: J }) || '';
      if (addr) {
        if (type === NTD.ADDR_TYPE_PROJECT && !data.projectAddress) data.projectAddress = addr;
        if (type === NTD.ADDR_TYPE_OWNER && !data.ownerAddress) data.ownerAddress = addr;
      }
      return true; // rows are sorted by address internal ID, first match per type wins
    });

    // GC = BC Project customer. Default address text + the names held on the customer record.
    if (customerId) {
      try {
        const cust = record.load({ type: record.Type.CUSTOMER, id: customerId });
        const addressee = getDefaultBillingAddressee(cust);
        const companyName = cust.getValue('companyname') || '';
        const gc = splitNameLine(cust.getValue('defaultaddress') || '', [
          addressee, companyName, cust.getValue('entityid'), cust.getValue('altname')
        ]);
        data.customerName = gc.name || addressee || companyName || '';
        data.customerAddress = gc.address;
      } catch (e) {
        log.error('Could not read default address of customer ' + customerId, e);
      }
    }

    log.debug('NTD data', data);
    return data;
  }

  // Splits "Name\nStreet\nCity ST Zip" into { name, address }.
  // The first line is taken off as the name only when it matches (ignoring case and
  // spaces) one of the names found on the record. Otherwise name = '' and the
  // address is returned whole, so a street line is never dropped.
  function splitNameLine(text, recordNames) {
    const norm = (s) => String(s || '').replace(/\s+/g, ' ').trim().toLowerCase();
    const lines = String(text || '').split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
    const names = (recordNames || []).map(norm).filter(Boolean);
    if (lines.length > 1 && names.indexOf(norm(lines[0])) !== -1) {
      return { name: lines[0], address: lines.slice(1).join('\n') };
    }
    return { name: '', address: lines.join('\n') };
  }

  // Addressee on the customer's default billing address (first address line if none is flagged)
  function getDefaultBillingAddressee(cust) {
    const count = cust.getLineCount({ sublistId: 'addressbook' });
    if (!count) return '';
    let line = 0;
    for (let i = 0; i < count; i++) {
      if (cust.getSublistValue({ sublistId: 'addressbook', fieldId: 'defaultbilling', line: i })) { line = i; break; }
    }
    try {
      const addr = cust.getSublistSubrecord({ sublistId: 'addressbook', fieldId: 'addressbookaddress', line: line });
      return String(addr.getValue('addressee') || '').trim();
    } catch (e) {
      log.error('Could not read addressee of customer ' + cust.id, e);
      return '';
    }
  }

  // Internal ID of the NTD template folder (top-level folder under SuiteScripts)
  function findTemplateFolderId(folderName) {
    let folderId = null;
    search.create({
      type: search.Type.FOLDER,
      filters: [['name', 'is', folderName]],
      columns: [search.createColumn({ name: 'parent' })]
    }).run().each((r) => {
      // Prefer the one directly under SuiteScripts (-15); otherwise take the first match
      if (!folderId || String(r.getValue({ name: 'parent' })) === '-15') folderId = r.id;
      return true;
    });
    if (!folderId) throw new Error('Folder "' + folderName + '" not found in the File Cabinet');
    log.debug('NTD template folder', folderId);
    return folderId;
  }

  // Absolute URL of the logo (templates load it with <@filecabinet src="...">).
  // Prefers the copy in the template folder, else any file with that name.
  function getLogoUrl(fileName, folderId) {
    let fileId = null;
    search.create({
      type: 'file',
      filters: [['name', 'is', fileName]],
      columns: [search.createColumn({ name: 'folder' })]
    }).run().each((r) => {
      if (!fileId || String(r.getValue({ name: 'folder' })) === String(folderId)) fileId = r.id;
      return true;
    });
    if (!fileId) {
      log.error('NTD logo missing', fileName + ' not found - pages print without the logo');
      return '';
    }
    const domain = nsUrl.resolveDomain({ hostType: nsUrl.HostType.APPLICATION });
    return 'https://' + domain + file.load({ id: fileId }).url;
  }

  // All files in the template folder, keyed by file name
  function getTemplateFiles(folderId) {
    const map = {};
    search.create({
      type: 'file',
      filters: [['folder', 'anyof', folderId]],
      columns: [search.createColumn({ name: 'name' })]
    }).run().each((r) => {
      map[r.getValue({ name: 'name' })] = r.id;
      return true;
    });
    log.debug('NTD template files', map);
    return map;
  }

  // Render one XML template file for the PO, save it in the temp folder, return its escaped URL
  function renderTemplateToTemp(templateName, label, ctx) {
    const templateFileId = ctx.templates[templateName];
    if (!templateFileId) {
      throw new Error('Template file "' + templateName + '" not found in folder ' + NTD.TEMPLATE_FOLDER);
    }
    const renderer = render.create();
    renderer.templateContent = file.load({ id: templateFileId }).getContents();
    renderer.addRecord('record', ctx.currRec);
    renderer.addRecord('subsidiary', ctx.subRec);
    renderer.addCustomDataSource({ format: render.DataSource.OBJECT, alias: 'proj', data: ctx.projData });
    renderer.addCustomDataSource({ format: render.DataSource.OBJECT, alias: 'ntd', data: ctx.ntdData || {} });

    const pdf = renderer.renderAsPdf();
    pdf.name = 'po_' + ctx.poId + '_' + ctx.stamp + '_' + label + '.pdf';
    return saveTemp(pdf, ctx);
  }

  // Copy an existing PDF into the temp folder (online) so the merge can read it.
  // Returns null if the file is not a PDF or cannot be read.
  function copyPdfToTemp(fileId, label, ctx) {
    try {
      const src = file.load({ id: fileId });
      if (src.fileType !== file.Type.PDF) {
        log.audit('Skipped non-PDF file', { id: fileId, name: src.name, type: src.fileType });
        return null;
      }
      const copy = file.create({
        name: 'po_' + ctx.poId + '_' + ctx.stamp + '_' + label + '.pdf',
        fileType: file.Type.PDF,
        contents: src.getContents() // base64 for PDFs; limit 10 MB
      });
      return saveTemp(copy, ctx);
    } catch (e) {
      log.error('Could not include file ' + fileId, e);
      return null;
    }
  }

  function saveTemp(pdf, ctx) {
    pdf.folder = TEMP_FOLDER;
    pdf.isOnline = true;
    const id = pdf.save();
    ctx.tempIds.push(id);
    return xml.escape({ xmlText: file.load({ id: id }).url });
  }

  // Files attached to the PO (Communication > Files), sorted by file name
  function getAttachedFileIds(poId) {
    const ids = [];
    search.create({
      type: search.Type.PURCHASE_ORDER,
      filters: [
        ['internalid', 'anyof', poId], 'AND',
        ['mainline', 'is', 'T']
      ],
      columns: [
        search.createColumn({ name: 'internalid', join: 'file' }),
        search.createColumn({ name: 'name', join: 'file', sort: search.Sort.ASC })
      ]
    }).run().each((r) => {
      const id = r.getValue({ name: 'internalid', join: 'file' });
      if (id && ids.indexOf(id) === -1) ids.push(id);
      return true;
    });
    return ids;
  }

  function deleteFilesById(ids) {
    ids.forEach((id) => {
      try { file.delete({ id: id }); } catch (e) { log.error('Temp file delete failed ' + id, e); }
    });
  }

  // =====================================================================
  //  Shared helpers
  // =====================================================================

  // Subsidiary main address with Attention on the line after the company name:
  //   Company Name
  //   Attention
  //   Addr1
  //   Addr2
  //   Addr3
  //   City, ST Zip
  //   Address Phone
  // Blank lines are dropped. Lines are separated by "\n"; in the template use
  //   ${ntd.companyAddress?html?replace("\n", "<br />")}   (NTD templates)
  //   ${proj.companyAddress?html?replace("\n", "<br />")}  (other templates)
  function getCompanyAddress(subRec) {
    try {
      const a = subRec.getSubrecord({ fieldId: 'mainaddress' });
      const v = (f) => String(a.getValue(f) || '').trim();
      const company = v('addressee') || subRec.getValue('legalname') || subRec.getValue('name') || '';
      const attention = v('attention');
      const cityLine = [v('city'), [v('state'), v('zip')].filter(Boolean).join(' ')]
        .filter(Boolean).join(', ');
      const lines = [
        company,
        attention !== company ? attention : '', // don't print the same line twice
        v('addr1'),
        v('addr2'),
        v('addr3'),
        cityLine,
        v('addrphone')
      ].filter(Boolean);
      log.debug('Company address (subsidiary ' + subRec.id + ')', lines);
      return lines.join('\n');
    } catch (e) {
      log.error('Could not build company address for subsidiary ' + subRec.id, e);
      return '';
    }
  }

  function getProjectData(projId, currRec, total) {
    var obj = {};
    if (projId) {
      search.create({
        type: "customrecord_cseg_bc_project",
        filters: [["internalidnumber", "equalto", projId]],
        columns: [
          search.createColumn({ name: "custrecord_bc_proj_manager", label: "Project Manager" }),
          search.createColumn({ name: "title", join: "CUSTRECORD_BC_PROJ_MANAGER", label: "Job Title" }),
          search.createColumn({ name: "email", join: "CUSTRECORD_BC_PROJ_MANAGER", label: "Email" }),
          search.createColumn({ name: "phone", join: "CUSTRECORD_BC_PROJ_MANAGER", label: "Phone" }),
          search.createColumn({ name: "custrecord_bc_address_address", join: "CUSTRECORD_BC_ADDRESS_PROJECT", label: "Address" }),
          search.createColumn({ name: "custrecord_bc_address_def_ship", join: "CUSTRECORD_BC_ADDRESS_PROJECT", label: "Default Shipping" }),
          search.createColumn({ name: "billaddress", join: "CUSTRECORD_BC_PROJ_CUSTOMER", label: "Billing Address" })
        ]
      }).run().each(function (result) {
        var defaultShipAdd = null;
        var man_title = result.getValue({ name: "title", join: "CUSTRECORD_BC_PROJ_MANAGER" });
        var man_mail = result.getValue({ name: "email", join: "CUSTRECORD_BC_PROJ_MANAGER" });
        var man_phone = result.getValue({ name: "phone", join: "CUSTRECORD_BC_PROJ_MANAGER" });
        var defaultShip = result.getValue({ name: "custrecord_bc_address_def_ship", join: "CUSTRECORD_BC_ADDRESS_PROJECT" });
        if (defaultShip) defaultShipAdd = result.getValue({ name: "custrecord_bc_address_address", join: "CUSTRECORD_BC_ADDRESS_PROJECT" });
        var billingAdd = result.getValue({ name: "billaddress", join: "CUSTRECORD_BC_PROJ_CUSTOMER" });

        if (man_title) obj.title = man_title;
        if (man_mail) obj.mail = man_mail;
        if (man_phone) obj.phone = man_phone;
        if (defaultShipAdd) obj.shipAdd = defaultShipAdd;
        if (billingAdd) obj.billAdd = billingAdd.replace(/\n/g, ", ");
        return true;
      });
    }

    // Retention % from the item lines
    var lineCount = currRec.getLineCount({ sublistId: 'item' });
    for (let i = 0; i < lineCount; i++) {
      obj.retenPer = currRec.getSublistValue({ sublistId: 'item', fieldId: 'custcol_bc_retentions_percentage', line: i });
    }
    obj.totalwords = numberToWords(total);
    obj.retenWords = numberToWords(obj.retenPer || 0) + ' Percent';
    log.debug('obj', obj);
    return obj;
  }

  function deleteTempFiles(folderId) {
    search.create({
      type: "file",
      filters: [["folder", "anyof", folderId]],
      columns: [search.createColumn({ name: "name" })]
    }).run().each(function (result) {
      file.delete({ id: result.id });
      return true;
    });
  }

  function renderCoverPage(currRec) {
    const renderer = render.create();
    renderer.addRecord('record', currRec);
    renderer.setTemplateByScriptId('CUSTTMPL_MULLINS_SUBCNTRCT_COVER_PAGE');
    let pdfFile_cover = renderer.renderAsPdf();
    pdfFile_cover.name = "subContractCover.pdf";
    pdfFile_cover.folder = TEMP_FOLDER;
    pdfFile_cover.isOnline = true;
    const fileId = pdfFile_cover.save();
    let rec_pdf = file.load({ id: fileId });
    return xml.escape({ xmlText: rec_pdf.url });
  }

  function numberToWords(amount) {
    var th = ['', 'Thousand', 'Million', 'Billion', 'Trillion'];
    var dg = ['Zero', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine'];
    var tn = ['Ten', 'Eleven', 'Twelve', 'Thirteen', 'Fourteen', 'Fifteen', 'Sixteen', 'Seventeen', 'Eighteen', 'Nineteen'];
    var tw = ['Twenty', 'Thirty', 'Forty', 'Fifty', 'Sixty', 'Seventy', 'Eighty', 'Ninety'];

    amount = Number(amount || 0).toFixed(2);
    var parts = amount.split('.');
    var num = parseInt(parts[0], 10);
    var cents = parseInt(parts[1], 10);

    function convert(n) {
      if (n < 10) return dg[n];
      if (n < 20) return tn[n - 10];
      if (n < 100) return tw[Math.floor(n / 10) - 2] + (n % 10 ? ' ' + dg[n % 10] : '');
      if (n < 1000) return dg[Math.floor(n / 100)] + ' Hundred' + (n % 100 ? ' ' + convert(n % 100) : '');
      for (var i = 0; i < th.length; i++) {
        var size = Math.pow(1000, i + 1);
        if (n < size) {
          return convert(Math.floor(n / Math.pow(1000, i))) + ' ' + th[i] + (n % Math.pow(1000, i) ? ' ' + convert(n % Math.pow(1000, i)) : '');
        }
      }
      return '';
    }

    var words = convert(num);
    if (cents > 0) {
      words += ' and ' + convert(cents) + ' cents';
    }

    return words;
  }

  return { onRequest };
});