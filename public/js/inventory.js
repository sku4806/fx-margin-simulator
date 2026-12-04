
import { nextSortState, sortTableRows, renderSortTh } from './modules/utils.js?v=20261126';

// --- 🛡️ CS/Admin 권한에 따른 견적서 버튼 및 체크박스 표시 제어 ---
function syncQuotationPermissionUI(canEdit) {
  const isAuthorized = (typeof canEdit === 'boolean') 
    ? canEdit 
    : ((typeof window.isCsOrAdminUser === 'function') ? window.isCsOrAdminUser() : false);

  const quoteBtn = document.getElementById('openQuotationModalBtn');
  const countBadge = document.getElementById('selectedQuoteCountBadge');
  
  if (quoteBtn) {
    if (isAuthorized) {
      quoteBtn.classList.remove('hidden');
    } else {
      quoteBtn.classList.add('hidden');
      if (countBadge) countBadge.classList.add('hidden');
    }
  }

  // Sales 계정이면 테이블 내 체크박스 열 숨김 처리
  const checkCells = document.querySelectorAll('.quote-select-checkbox, #quoteSelectAll, #quoteSelectAllFulfillment');
  checkCells.forEach(el => {
    const parentThTd = el.closest('th, td');
    if (parentThTd) {
      if (isAuthorized) {
        parentThTd.classList.remove('hidden');
      } else {
        parentThTd.classList.add('hidden');
      }
    }
  });
}


// --- 📄 견적서 다중 품목 체크박스 유틸 ---
function updateSelectedQuoteCount() {
  const checked = document.querySelectorAll('.quote-select-checkbox:checked');
  const badge = document.getElementById('selectedQuoteCountBadge');
  const btn = document.getElementById('openQuotationModalBtn');
  const batchBtn = document.getElementById('batchPurchaseRequisitionBtn');
  const batchCount = document.getElementById('batchPurchaseCount');

  if (checked.length > 0) {
    if (badge) {
      badge.innerText = `${checked.length}건 선택`;
      badge.classList.remove('hidden');
    }
    if (btn) btn.innerHTML = `<span>📄</span> ${checked.length}개 품목 견적서 출력 (PDF)`;
    if (batchBtn) {
      batchBtn.classList.remove('hidden');
    }
    if (batchCount) {
      batchCount.innerText = checked.length;
    }
  } else {
    if (badge) badge.classList.add('hidden');
    if (btn) btn.innerHTML = `<span>📄</span> 공식 견적서 발행 (PDF)`;
    if (batchBtn) {
      batchBtn.classList.add('hidden');
    }
    if (batchCount) {
      batchCount.innerText = '0';
    }
  }
}

export function openBatchPurchaseRequisition() {
  const checked = document.querySelectorAll('.quote-select-checkbox:checked');
  if (!checked || checked.length === 0) {
    alert('구매품의서에 등록할 부품 품목을 최소 1개 이상 체크해 주세요.');
    return;
  }
  const selectedIds = Array.from(checked).map(cb => cb.value);
  const allItems = (window.cachedItems && window.cachedItems.length > 0) ? window.cachedItems : cachedItems;
  const selectedItems = [];
  selectedIds.forEach(id => {
    const item = allItems.find(it => String(it.id) === String(id));
    if (item) selectedItems.push(item);
  });
  if (selectedItems.length === 0) {
    alert('선택한 품목의 상세 재고 데이터를 찾을 수 없습니다.');
    return;
  }
  if (typeof window.openPurchaseRequisitionForParts === 'function') {
    window.openPurchaseRequisitionForParts(selectedItems);
  } else if (typeof window.openPurchaseRequisitionForPart === 'function') {
    window.openPurchaseRequisitionForPart(selectedItems[0]);
  }
}
window.openBatchPurchaseRequisition = openBatchPurchaseRequisition;

document.addEventListener('change', function(e) {
  if (e.target && (e.target.id === 'quoteSelectAll' || e.target.id === 'quoteSelectAllFulfillment')) {
    const isChecked = e.target.checked;
    document.querySelectorAll('.quote-select-checkbox').forEach(cb => {
      cb.checked = isChecked;
    });
    const el1 = document.getElementById('quoteSelectAll');
    const el2 = document.getElementById('quoteSelectAllFulfillment');
    if (el1) el1.checked = isChecked;
    if (el2) el2.checked = isChecked;
    if (typeof updateSelectedQuoteCount === 'function') updateSelectedQuoteCount();
  }
  if (e.target && e.target.classList.contains('quote-select-checkbox')) {
    if (typeof updateSelectedQuoteCount === 'function') updateSelectedQuoteCount();
  }
});
window.updateSelectedQuoteCount = updateSelectedQuoteCount;

window.isPrecisionMode = false;
let lastRenderArgs = null;
function getKindBadge(kindRaw) {
  const k = String(kindRaw || 'DOMESTIC').trim().toUpperCase();
  if (k.includes('외자') || k === 'IMPORT' || k === 'OVERSEAS') {
    return '<span class="px-1.5 py-0.5 rounded text-[9px] font-black bg-blue-100 text-blue-800 border border-blue-200">외자</span>';
  } else if (k.includes('비정식') || k === 'INFORMAL' || k.includes('반납') || k.includes('불용')) {
    return '<span class="px-1.5 py-0.5 rounded text-[9px] font-black bg-amber-100 text-amber-800 border border-amber-200">비정식</span>';
  } else if (k.includes('분할') || k === 'SPLIT') {
    return '<span class="px-1.5 py-0.5 rounded text-[9px] font-black bg-purple-100 text-purple-800 border border-purple-200">분할</span>';
  } else {
    return '<span class="px-1.5 py-0.5 rounded text-[9px] font-black bg-indigo-100 text-indigo-800 border border-indigo-200">내자</span>';
  }
}

import { sbClient } from './supabase.js';
import { syncShipmentLifecycle } from './shipments.js?v=20261123_opt2';

let cachedItems = [];
const INV_CACHE_KEY = 'bsk_inv_snapshot_v1';

export function getLocalInventorySnapshot() {
  try {
    const raw = localStorage.getItem(INV_CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (parsed && Array.isArray(parsed.items) && parsed.items.length > 0) {
      return parsed.items;
    }
  } catch (_) {}
  return null;
}

function saveLocalInventorySnapshot(items) {
  try {
    if (Array.isArray(items) && items.length > 0) {
      localStorage.setItem(INV_CACHE_KEY, JSON.stringify({ ts: Date.now(), items }));
    }
  } catch (_) {}
}

export async function fetchInventoryItems() {
  if (!sbClient) return [];

  // 🚀 Supabase 1,000건 제한 우회: 1·2청크(0~1999) 동시 병렬(Promise.all) 로드로 대기시간 50% 단축
  const chunkSize = 1000;
  const fetchChunk = (from, to) =>
    sbClient
      .from('inventory_items')
      .select('*')
      .range(from, to)
      .order('entry_date', { ascending: false, nullsFirst: false });

  const [r1, r2] = await Promise.all([fetchChunk(0, chunkSize - 1), fetchChunk(chunkSize, chunkSize * 2 - 1)]);
  if (r1.error) throw r1.error;
  if (r2.error) throw r2.error;

  let allData = [...(r1.data || []), ...(r2.data || [])];

  // 2,000건 초과 시에만 추가 청크 순차 로드
  let nextFrom = chunkSize * 2;
  let lastLen = (r2.data || []).length;
  while (lastLen === chunkSize) {
    const res = await fetchChunk(nextFrom, nextFrom + chunkSize - 1);
    if (res.error) throw res.error;
    const rows = res.data || [];
    allData = allData.concat(rows);
    lastLen = rows.length;
    nextFrom += chunkSize;
  }

  cachedItems = allData.map(item => ({
    id: item.id,
    maker: item.maker || '-',
    partName: item.part_name || '-',
    part_name: item.part_name || '-',
    dateCode: item.date_code || '-',
    date_code: item.date_code || '-',
    stock: parseInt(item.stock) || 0,
    arrangedQty: parseInt(item.arranged_qty) || 0,
    arranged_qty: parseInt(item.arranged_qty) || 0,
    spq: parseInt(item.spq) || null,
    unitUsd: parseFloat(item.unit_usd) || 0,
    unit_usd: parseFloat(item.unit_usd) || 0,
    shipFx: parseFloat(item.ship_fx) || 1350,
    ship_fx: parseFloat(item.ship_fx) || 1350,
    soldPriceUsd: parseFloat(item.sold_price_usd) || 0,
    sold_price_usd: parseFloat(item.sold_price_usd) || 0,
    entryDate: item.entry_date || '-',
    entry_date: item.entry_date || '-',
    owner: (typeof window.toEnglishSalesName === 'function') ? window.toEnglishSalesName(item.owner, 'BSK') : (item.owner || 'BSK'),
    customer: (item.customer && !/bigshine/i.test(item.customer)) ? item.customer : '-',
    realCustomer: item.real_customer || '-',
    real_customer: item.real_customer || '-',
    poNo: item.po_no || '',
    po_no: item.po_no || '',
    application: item.application || '',
    bizType: item.biz_type || 'DOMESTIC',
    biz_type: item.biz_type || 'DOMESTIC',
    orderStatus: item.order_status || '배정요청',
    order_status: item.order_status || '배정요청',
    paymentTerms: item.payment_terms || 'Net 30',
    payment_terms: item.payment_terms || 'Net 30',
    currency: item.currency || 'USD',
    invoiceNo: item.invoice_no || '',
    invoice_no: item.invoice_no || '',
    taxDate: item.tax_date || '',
    tax_date: item.tax_date || '',
    trackingNo: item.tracking_no || '',
    tracking_no: item.tracking_no || '',
    paymentStatus: item.payment_status || '미수',
    payment_status: item.payment_status || '미수',
    dueDate: item.due_date || '',
    due_date: item.due_date || '',
    shippedDate: item.shipped_date || '',
    shipped_date: item.shipped_date || '',
    settledDate: item.settled_date || '',
    settled_date: item.settled_date || '',
    settledFx: parseFloat(item.settled_fx) || null,
    settled_fx: parseFloat(item.settled_fx) || null,
    margin: parseFloat(item.margin) || 20,
    isSpa: item.is_spa || false,
    is_spa: item.is_spa || false,
    approvedDebitUsd: parseFloat(item.approved_debit_usd) || 0,
    approved_debit_usd: parseFloat(item.approved_debit_usd) || 0,
    memo: item.memo || ''
  }));

  window.cachedItems = cachedItems;
  saveLocalInventorySnapshot(cachedItems);
  return cachedItems;
}

export function getCachedItem(id) {
  return cachedItems.find(item => String(item.id) === String(id));
}

export function filterItems({ query = '', filterMaker = '', filterOwner = '', filterPayment = '' }) {
  const q = query.toLowerCase().trim();
  return cachedItems.filter(item => {
    const owner = (item.owner || '').toLowerCase().trim();
    let matchOwnerSearch = owner.includes(q);
    if (!matchOwnerSearch && q) {
      if ((q === 'joye' || q === 'joey' || q.includes('조지윤')) && (owner === 'joey' || owner === 'joye')) {
        matchOwnerSearch = true;
      } else if ((q === 'paul' || q.includes('김현진')) && owner === 'paul') {
        matchOwnerSearch = true;
      } else if ((q === 'steve' || q.includes('황환')) && owner === 'steve') {
        matchOwnerSearch = true;
      } else if ((q === 'dustin' || q.includes('김명호')) && owner === 'dustin') {
        matchOwnerSearch = true;
      } else if ((q === 'william' || q.includes('고기봉')) && (owner === 'william' || owner === 'wiliam')) {
        matchOwnerSearch = true;
      } else if ((q === 'allen' || q.includes('박재범')) && owner === 'allen') {
        matchOwnerSearch = true;
      } else if ((q === 'kelly' || q.includes('김경래')) && owner === 'kelly') {
        matchOwnerSearch = true;
      } else if ((q === 'eric' || q.includes('이재상')) && owner === 'eric') {
        matchOwnerSearch = true;
      }
    }

    const matchQuery = !q ||
      item.partName.toLowerCase().includes(q) ||
      item.maker.toLowerCase().includes(q) ||
      ((item.customer && !/bigshine/i.test(item.customer)) ? item.customer : '-').toLowerCase().includes(q) ||
      item.realCustomer.toLowerCase().includes(q) ||
      item.poNo.toLowerCase().includes(q) ||
      item.application.toLowerCase().includes(q) ||
      matchOwnerSearch ||
      item.dateCode.toLowerCase().includes(q) ||
      item.trackingNo.toLowerCase().includes(q) ||
      item.invoiceNo.toLowerCase().includes(q);

    const matchMaker = !filterMaker || item.maker.toLowerCase() === filterMaker.toLowerCase();
    
    let matchOwner = true;
    if (filterOwner && !['ALL', '전체', 'SALES 전체', '세일즈 전체'].includes(filterOwner.toUpperCase())) {
      const fo = filterOwner.toLowerCase().trim();
      if (fo === 'joye' || fo === 'joey') {
        matchOwner = owner === 'joey' || owner === 'joye';
      } else {
        matchOwner = owner === fo || owner.includes(fo) || fo.includes(owner);
      }
    }

    const matchPayment = !filterPayment || item.paymentStatus.toLowerCase() === filterPayment.toLowerCase();

    return matchQuery && matchMaker && matchOwner && matchPayment;
  });
}

export async function upsertInventoryItem(payload, editingItemId = null) {
  if (!sbClient) throw new Error("클라이언트 미연결");

  if (editingItemId) {
    const { data, error } = await sbClient
      .from('inventory_items')
      .update(payload)
      .eq('id', editingItemId)
      .select();
    if (error) throw error;
    const updated = data && data[0] ? data[0] : { id: editingItemId, ...payload };

    // '출하완료' 상태로 저장 시 legacy_shipments에 자동 출하 이력 등록 / 롤백
    const itemId = editingItemId || (updated && updated.id);
    if (itemId) {
      await syncShipmentLifecycle(itemId, payload, updated);
    }
    return updated;
  } else {
    const { data, error } = await sbClient
      .from('inventory_items')
      .insert([payload])
      .select();
    if (error) throw error;
    const inserted = data && data[0] ? data[0] : payload;
    if (inserted?.id) {
      await syncShipmentLifecycle(inserted.id, payload, inserted);
    }
    return inserted;
  }
}

export async function splitInventoryShipment(targetId, splitQty, soldPriceUsd, customer, owner, deadStockAction) {
  if (!sbClient) throw new Error("클라이언트 미연결");
  const orig = getCachedItem(targetId);
  if (!orig) throw new Error("분할 대상을 찾을 수 없습니다.");
  if (splitQty >= orig.stock) throw new Error("분할 수량은 전체 보유 재고보다 작아야 합니다.");

  const remainQty = orig.stock - splitQty;
  const remainOwner = (deadStockAction === 'hq') ? '본사 일반재고' : orig.owner;
  const remainMemo = (deadStockAction === 'hq')
    ? (orig.memo ? `${orig.memo} [본사 이관 잔여재고]` : '[본사 이관 잔여재고]')
    : orig.memo;

  const { error: updErr } = await sbClient
    .from('inventory_items')
    .update({
      stock: remainQty,
      owner: remainOwner,
      memo: remainMemo
    })
    .eq('id', targetId);

  if (updErr) throw updErr;

  const { error: insErr } = await sbClient
    .from('inventory_items')
    .insert([{
      maker: orig.maker,
      part_name: orig.partName,
      date_code: orig.dateCode,
      stock: splitQty,
      arranged_qty: 0,
      spq: orig.spq,
      unit_usd: orig.unitUsd,
      ship_fx: orig.shipFx,
      sold_price_usd: soldPriceUsd,
      entry_date: orig.entryDate,
      owner: owner || orig.owner,
      customer: customer || orig.customer,
      real_customer: orig.realCustomer,
      po_no: orig.poNo,
      application: orig.application,
      biz_type: orig.bizType,
      order_status: '출하준비',
      payment_terms: orig.paymentTerms,
      currency: orig.currency,
      invoice_no: '',
      tax_date: null,
      tracking_no: '',
      payment_status: '미수',
      margin: orig.margin,
      is_spa: orig.isSpa,
      approved_debit_usd: orig.approvedDebitUsd,
      memo: `[부분 출하 분할] 원 건 #${orig.id}에서 ${splitQty}EA 분할`
    }]);

  if (insErr) throw insErr;
}

export async function deleteInventoryItem(id) {
  if (!sbClient) throw new Error("클라이언트 미연결");
  const { error } = await sbClient
    .from('inventory_items')
    .delete()
    .eq('id', id);
  if (error) throw error;
}

export function renderInventoryHeaders(activeTab) {
  const thead = document.getElementById('inventoryTableHeader');
  if (!thead) return;
  const th = (label, sortKey, thClass, align = 'left') =>
    renderSortTh({ label, sortKey, state: inventorySortState, handlerName: 'toggleInventorySort', thClass, align });

  if (activeTab === 'sales') {
    thead.innerHTML = `
      <tr class="bg-slate-100/95 text-slate-700 text-[11px] font-bold border-b border-slate-200 select-none">
        <th class="py-2.5 px-3 text-center w-12 no-print"><input type="checkbox" id="quoteSelectAll" class="rounded cursor-pointer" title="전체 선택"></th>
        ${th('KIND', 'kind', 'py-2.5 px-2 text-center whitespace-nowrap w-[6%]', 'center')}
        ${th('CNAME / 입고일', 'cname', 'py-2.5 px-2 text-left w-[14%]', 'left')}
        ${th('SALES', 'sales', 'py-2.5 px-2 text-center whitespace-nowrap w-[8%]', 'center')}
        ${th('PART# / MFG', 'part', 'py-2.5 px-2 text-left w-[27%] min-w-[210px]', 'left')}
        ${th('재고량 / 배정', 'stock', 'py-2.5 px-2 text-right whitespace-nowrap w-[9%]', 'right')}
        ${th('원가(₩) / 가용', 'unit_krw', 'py-2.5 px-2 text-right whitespace-nowrap w-[9%]', 'right')}
        ${th('AMOUNT(₩)', 'amount_krw', 'py-2.5 px-2 text-right whitespace-nowrap w-[9%]', 'right')}
        ${th('PONO', 'pono', 'py-2.5 px-2 text-left w-[18%]', 'left')}
      </tr>
    `;
  } else {
    thead.innerHTML = `
      <tr class="bg-slate-100/95 text-slate-700 text-[10px] font-bold border-b border-slate-200 select-none">
        <th class="py-2.5 px-3 text-center w-12 no-print"><input type="checkbox" id="quoteSelectAllFulfillment" class="rounded cursor-pointer" title="전체 선택"></th>
        ${th('상태 / SALES', 'status_sales', 'py-2.5 px-1.5 text-center whitespace-nowrap w-[8%]', 'center')}
        ${th('계약처', 'cname', 'py-2.5 px-2 text-left w-[14%]', 'left')}
        ${th('PART NO / MFG', 'part', 'py-2.5 px-2 text-left w-[19%]', 'left')}
        ${th('수량 / 배정', 'stock', 'py-2.5 px-2 text-right whitespace-nowrap w-[9%]', 'right')}
        ${th('판매·원가(₩) / 가용', 'unit_krw', 'py-2.5 px-2 text-right whitespace-nowrap w-[10%]', 'right')}
        ${th('입고 / 출고일', 'entry_date', 'py-2.5 px-2 text-left whitespace-nowrap w-[11%]', 'left')}
        ${th('PO / 송장(B/L)', 'pono', 'py-2.5 px-2 text-left w-[16%]', 'left')}
        <th class="py-2.5 px-2 text-center whitespace-nowrap w-[13%]">관리</th>
      </tr>
    `;
  }
}

function generateLegacyMasterRow(item, canEdit) {
  const isCsAdmin = (typeof canEdit !== 'undefined' && canEdit !== null) 
    ? !!canEdit 
    : (typeof window.isCsOrAdminUser === 'function' ? window.isCsOrAdminUser() : false);
  const stock = Number(item.stock) || 0;
  const unitUsd = Number(item.unitUsd ?? item.unit_usd) || 0;
  const amount = stock * unitUsd;
  const shipFx = Number(item.shipFx ?? item.ship_fx) || 1350;
  const amountKrw = Math.round(amount * shipFx);

  const rawArranged = Number(item.arrangedQty ?? item.arranged_qty) || 0;
  const isExplicitAlloc = (item.orderStatus === '배정완료' || item.orderStatus === '배정요청');
  const arrangedQty = rawArranged > 0 ? Math.min(stock, rawArranged) : (isExplicitAlloc ? stock : 0);
  const notArranQty = Math.max(0, stock - arrangedQty);

  const kind = item.bizType || item.biz_type || 'DOMESTIC';
  const cname = (item.customer && !/bigshine/i.test(item.customer)) ? item.customer : '-';
  const sales = (typeof window.toEnglishSalesName === 'function') ? window.toEnglishSalesName(item.owner, 'BSK') : (item.owner || 'BSK');
  const part = item.partName || item.part_name || '-';
  const rawDate = item.entryDate || item.entry_date || '-';
  const entryDate = rawDate.length >= 10 ? rawDate.slice(2, 10) : rawDate;
  const mfg = item.maker || '-';
  const pono = (item.poNo || item.po_no || '').trim();
  const invNo = (item.invoiceNo || item.invoice_no || '').trim();
  const paymentStatus = item.paymentStatus || item.payment_status || '미수';

  let poDisplayHtml = '';
  if (pono) {
    poDisplayHtml = `
      <div class="font-bold text-indigo-950 font-mono text-[10px] truncate" title="발주번호: ${pono}">PO: ${pono}</div>
      ${invNo && invNo !== pono ? `<div class="text-[9px] text-slate-400 font-mono truncate" title="입고송장: ${invNo}">INV: ${invNo}</div>` : ''}
    `;
  } else if (invNo && invNo.toUpperCase().startsWith('OTH')) {
    poDisplayHtml = `
      <div class="truncate text-[10px]" title="실사/조정 재고 (송장: ${invNo})">
        <span class="bg-amber-100 text-amber-800 font-bold px-1 py-0.2 rounded text-[9px] mr-1">실사재고</span>
        <span class="font-mono text-slate-500 text-[9px]">${invNo}</span>
      </div>
    `;
  } else if (invNo) {
    poDisplayHtml = `<div class="font-mono text-slate-500 text-[10px] truncate" title="송장: ${invNo}"><span class="text-slate-400 text-[9px]">INV:</span> ${invNo}</div>`;
  } else {
    poDisplayHtml = `<div class="font-mono text-slate-400 text-[10px]">-</div>`;
  }

  return `
    <tr id="row-item-${item.id}" data-item-id="${item.id}" class="hover:bg-indigo-50/70 transition-colors border-b border-slate-200 text-[11px] cursor-pointer" title="클릭 시 상단 견적 계산기에 품목 단가/수량 즉시 반영" onclick="window.loadFormFromItem && window.loadFormFromItem('${item.id}')">
      <td class="py-2.5 px-3 text-center align-middle no-print" onclick="event.stopPropagation()"><input type="checkbox" class="quote-select-checkbox rounded cursor-pointer w-3.5 h-3.5" value="${item.id}" onchange="updateSelectedQuoteCount()"></td><td class="py-2.5 px-2 text-center align-middle whitespace-nowrap">
        ${getKindBadge(kind)}
      </td>
      <td class="py-2.5 px-2 align-middle">
        ${cname !== '-' ? `<button type="button" onclick="event.stopPropagation(); window.openCustomer360Modal && window.openCustomer360Modal('${cname.replace(/'/g, "\\'")}')" class="font-bold text-slate-800 hover:text-indigo-700 hover:underline truncate max-w-[150px] block text-left cursor-pointer" title="클릭하여 [${cname}] 360° 고객사 통합 브리핑 보기">${cname}</button>` : `<div class="font-bold text-slate-400">-</div>`}
        <div class="text-[10px] text-slate-400 font-mono mt-0.5 flex items-center flex-wrap">입고: ${entryDate}${getFifoAgingBadgeHtml(rawDate, stock)}</div>
      </td>
      <td class="py-2.5 px-2 text-center align-middle whitespace-nowrap">
        <div class="font-bold text-indigo-800">${sales}</div>
      </td>
      <td class="py-2.5 px-2 align-middle">
        <div class="flex items-center gap-1.5 whitespace-nowrap">
          <span class="font-black text-indigo-950 truncate max-w-[170px]" title="${part}">${part}</span>
          <button type="button" onclick="event.stopPropagation(); window.openPriceHistoryModal && window.openPriceHistoryModal('${part.replace(/'/g, "\\'")}')" class="px-1.5 py-0.5 bg-indigo-50 hover:bg-indigo-100 text-indigo-700 rounded border border-indigo-200 font-bold text-[10px] cursor-pointer shrink-0" title="품목별 과거 단가 & 마진 이력 추적">📈</button>
          ${isCsAdmin ? `
            <button type="button" onclick="event.stopPropagation(); window.handleStockToOrder && window.handleStockToOrder('${item.id}')" class="px-2 py-0.5 bg-emerald-700 hover:bg-emerald-800 text-white rounded font-bold text-[10px] cursor-pointer whitespace-nowrap shadow-2xs flex items-center gap-0.5 shrink-0" title="해당 재고 품목으로 수주·출하 등록 진행 (CS 및 관리자 전용)">📦 수주</button>
          ` : ''}
        </div>
        <div class="text-[10px] text-slate-500 font-medium mt-0.5">MFG: <span class="font-bold text-slate-700">${mfg}</span></div>
      </td>
      <td class="py-2.5 px-2 text-right align-middle whitespace-nowrap">
        <div class="font-black text-slate-900">${stock.toLocaleString()} EA</div>
        <div class="text-[10px] text-amber-700 font-semibold mt-0.5">배정: ${arrangedQty.toLocaleString()}</div>
      </td>
      <td class="py-2.5 px-2 text-right align-middle whitespace-nowrap">
        <div class="text-slate-900 font-bold">
          ₩${window.isPrecisionMode 
            ? (unitUsd * (Number(item.shipFx ?? item.ship_fx) || 1350)).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 }) 
            : Math.round(unitUsd * (Number(item.shipFx ?? item.ship_fx) || 1350)).toLocaleString()}
        </div>
        <div class="text-[10px] text-slate-500 font-mono mt-0.5">($${unitUsd.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: window.isPrecisionMode ? 4 : 3 })})</div>
        <div class="text-[10px] text-emerald-700 font-semibold mt-0.5">가용: ${notArranQty.toLocaleString()}</div>
      </td>
      <td class="py-2.5 px-2 text-right align-middle whitespace-nowrap">
        <div class="font-bold text-rose-600 text-xs">
          ₩${window.isPrecisionMode 
            ? (amount * (Number(item.shipFx ?? item.ship_fx) || 1350)).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 }) 
            : Math.round(amount * (Number(item.shipFx ?? item.ship_fx) || 1350)).toLocaleString()}
        </div>
        <div class="text-[10px] text-slate-400 font-mono mt-0.5">($${amount.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: window.isPrecisionMode ? 4 : 2 })})</div>
      </td>
      <td class="py-2.5 px-2 align-middle max-w-[220px]">
        ${poDisplayHtml}
        ${(item.trackingNo || item.tracking_no) ? `<button type="button" onclick="event.stopPropagation(); window.openTrackingModal && window.openTrackingModal('${String(item.trackingNo || item.tracking_no).replace(/'/g, '')}')" class="mt-0.5 inline-flex items-center gap-0.5 text-[10px] font-mono font-bold text-sky-700 bg-sky-50 hover:bg-sky-100 border border-sky-200 px-1.5 py-0.5 rounded cursor-pointer" title="운송장/AWB 실시간 배송 조회"><span>🚚</span> ${item.trackingNo || item.tracking_no}</button>` : ''}
      </td>
    </tr>
  `;
}

function generateFulfillmentRow(item, canEdit) {
  const rawDate = item.entryDate || item.entry_date || '-';
  const entryDate = rawDate.length >= 10 ? rawDate.slice(2, 10) : rawDate;
  const rawShipDate = item.shippedDate || item.shipped_date || '';
  const displayShipDate = (rawShipDate && rawShipDate !== '-' && rawShipDate !== 'null') 
    ? (rawShipDate.length >= 10 ? rawShipDate.slice(2, 10) : rawShipDate) 
    : '';

  const stock = Number(item.stock) || 0;
  const unitUsd = Number(item.unitUsd ?? item.unit_usd) || 0;
  const soldPrice = Number(item.soldPriceUsd ?? item.sold_price_usd) || 0;
  const amount = stock * unitUsd;

  const rawArranged = Number(item.arrangedQty ?? item.arranged_qty) || 0;
  const isExplicitAlloc = (item.orderStatus === '배정완료' || item.orderStatus === '배정요청');
  const arrangedQty = rawArranged > 0 ? Math.min(stock, rawArranged) : (isExplicitAlloc ? stock : 0);
  const notArranQty = Math.max(0, stock - arrangedQty);

  const kind = item.bizType || item.biz_type || 'DOMESTIC';
  const cname = (item.customer && !/bigshine/i.test(item.customer)) ? item.customer : '-';
  const realCust = item.realCustomer || item.real_customer || '-';
  const sales = (typeof window.toEnglishSalesName === 'function') ? window.toEnglishSalesName(item.owner, 'BSK') : (item.owner || 'BSK');
  const part = item.partName || item.part_name || '-';
  const mfg = item.maker || '-';
  const pono = (item.poNo || item.po_no || '').trim();
  const invNo = (item.invoiceNo || item.invoice_no || '').trim();
  const orderStatus = item.orderStatus || item.order_status || '배정요청';
  const paymentStatus = item.paymentStatus || item.payment_status || '미수';
  const trackingNo = (item.trackingNo || item.tracking_no || '').trim();

  let poDisplayHtml = '';
  if (pono) {
    poDisplayHtml = `<div class="font-mono font-bold text-slate-800 truncate max-w-[140px]" title="발주번호: ${pono}">PO: ${pono}</div>`;
  } else if (invNo && invNo.toUpperCase().startsWith('OTH')) {
    poDisplayHtml = `<div class="font-mono text-amber-800 truncate max-w-[140px] text-[10px]" title="실사/조정 재고 (송장: ${invNo})"><span class="bg-amber-100 text-amber-800 font-bold px-1 py-0.2 rounded text-[9px] mr-1">실사</span>${invNo}</div>`;
  } else if (invNo) {
    poDisplayHtml = `<div class="font-mono text-slate-500 truncate max-w-[140px] text-[10px]" title="송장: ${invNo}"><span class="text-slate-400 text-[9px]">INV:</span>${invNo}</div>`;
  } else {
    poDisplayHtml = `<div class="font-mono text-slate-400 truncate max-w-[140px]">PO: -</div>`;
  }

  // 권한 판별: canEdit가 전달되지 않았을 경우 window.isCsOrAdminUser 직접 확인
  const isAuthorized = (typeof canEdit === 'boolean') 
    ? canEdit 
    : ((typeof window.isCsOrAdminUser === 'function') ? window.isCsOrAdminUser() : false);

  return `
    <tr id="row-item-${item.id}" data-item-id="${item.id}" class="hover:bg-indigo-50/70 transition-colors border-b border-slate-200 text-[11px] cursor-pointer" title="클릭 시 우측 상세 수주/출하 수정 드로어 오픈" onclick="window.loadFormFromItem && window.loadFormFromItem('${item.id}')">
      <td class="py-2.5 px-3 text-center align-middle no-print" onclick="event.stopPropagation()"><input type="checkbox" class="quote-select-checkbox rounded cursor-pointer w-3.5 h-3.5" value="${item.id}" onchange="updateSelectedQuoteCount()"></td>
      <!-- 1. 상태 / SALES -->
      <td class="py-2.5 px-1.5 text-center align-middle whitespace-nowrap">
        <span class="text-[9px] font-bold px-1.5 py-0.5 rounded-full ${getStatusBadgeClass(orderStatus)}">${orderStatus}</span>
        <div class="text-[9px] text-indigo-800 font-bold mt-1">${sales}</div>
      </td>
      <!-- 2. 계약처 -->
      <td class="py-2.5 px-2 align-middle">
        ${cname !== '-' ? `<button type="button" onclick="event.stopPropagation(); window.openCustomer360Modal && window.openCustomer360Modal('${cname.replace(/'/g, "\\'")}')" class="font-bold text-slate-800 hover:text-indigo-700 hover:underline truncate max-w-[130px] block text-left cursor-pointer" title="클릭하여 [${cname}] 360° 고객사 통합 브리핑 보기">${cname}</button>` : `<div class="font-bold text-slate-400">-</div>`}
        ${(realCust && realCust !== '-' && realCust !== cname) ? `<div class="text-[9px] text-indigo-700 font-normal truncate">↳ ${realCust}</div>` : ''}
      </td>
      <!-- 3. PART NO / MFG -->
      <td class="py-2.5 px-2 align-middle">
        <div class="flex items-center gap-1.5">
          <span class="font-black text-indigo-950 truncate max-w-[150px]" title="${part}">${part}</span>
          <button type="button" onclick="event.stopPropagation(); window.openPriceHistoryModal && window.openPriceHistoryModal('${part.replace(/'/g, "\\'")}')" class="px-1.5 py-0.5 bg-indigo-50 hover:bg-indigo-100 text-indigo-700 rounded border border-indigo-200 font-bold text-[10px] cursor-pointer" title="과거 매입·판매·견적 단가 이력 추적">📈</button>
        </div>
        <div class="text-[10px] text-slate-500 font-medium mt-0.5">${mfg} · <span class="text-indigo-600 font-bold">${kind}</span></div>
      </td>
      <!-- 4. 수량 / 배정 -->
      <td class="py-2.5 px-2 text-right align-middle whitespace-nowrap">
        <div class="font-black text-slate-900">${stock.toLocaleString()} EA</div>
        <div class="text-[10px] text-amber-700 font-semibold mt-0.5">배정:${arrangedQty.toLocaleString()}</div>
      </td>
      <!-- 5. 판매·원가(₩) / 가용 -->
      <td class="py-2.5 px-2 text-right align-middle whitespace-nowrap">
        <div class="whitespace-nowrap">
          ${soldPrice > 0 
            ? `<span class="text-[9px] font-bold text-indigo-500 mr-1">[판매가]</span><span class="font-black text-indigo-950 text-xs">$${soldPrice.toFixed(3)}</span>`
            : `<span class="text-[9px] font-bold text-slate-400 mr-1">[매입원가]</span><span class="font-bold text-slate-600 text-xs">$${unitUsd.toFixed(3)}</span>`
          }
        </div>
        <div class="text-[10px] text-emerald-700 font-semibold mt-0.5">가용:${notArranQty.toLocaleString()}</div>
      </td>
      <!-- 6. 입고 / 출고일 -->
      <td class="py-2.5 px-2 text-left align-middle whitespace-nowrap text-[10px]">
        <div class="font-bold text-slate-700">입고: ${entryDate}</div>
        <div class="font-bold ${displayShipDate ? 'text-indigo-700' : 'text-slate-400'} mt-0.5">
          출고: ${displayShipDate ? displayShipDate : '<span class="text-amber-600 font-semibold">미출하</span>'}
        </div>
      </td>
      <!-- 7. PO / 송장(B/L) -->
      <td class="py-2.5 px-2 text-[10px] text-slate-600 align-middle">
        ${poDisplayHtml}
        <div class="mt-0.5 flex items-center justify-between gap-1 bg-slate-50 border border-slate-200 rounded px-1.5 py-0.5">
          <span class="font-mono font-bold text-slate-800 text-[9px] truncate" title="${trackingNo}">
            ${trackingNo ? trackingNo : '<span class="text-slate-400 font-normal">B/L 미등록</span>'}
          </span>
          ${trackingNo ? `<button type="button" onclick="event.stopPropagation(); window.openTrackingModal && window.openTrackingModal('${trackingNo}')" class="shrink-0 text-[9px] bg-indigo-50 text-indigo-700 font-bold px-1 py-0.5 rounded border">🚚</button>` : ''}
        </div>
      </td>
      <!-- 8. 관리 (권한 분기: CS/Admin -> 수정/분할/삭제, Sales -> 조회전용) -->
      <td class="py-2.5 px-2 text-center select-none whitespace-nowrap align-middle" onclick="event.stopPropagation()">
        ${isAuthorized ? `
        <div class="inline-flex items-center justify-center gap-1">
          <button type="button" onclick="event.stopPropagation(); window.loadFormFromItem && window.loadFormFromItem('${item.id}')" class="px-1.5 py-0.5 bg-indigo-50 hover:bg-indigo-100 text-indigo-700 rounded border border-indigo-200 text-[10px] font-bold">수정</button>
          <button type="button" onclick="event.stopPropagation(); window.openSplitModal && window.openSplitModal('${item.id}')" class="px-1.5 py-0.5 bg-amber-50 hover:bg-amber-100 text-amber-800 rounded border border-amber-300 text-[10px] font-bold">분할</button>
          <button type="button" onclick="event.stopPropagation(); window.handleDeleteItem && window.handleDeleteItem('${item.id}')" class="px-1.5 py-0.5 bg-rose-50 hover:bg-rose-100 text-rose-700 rounded border border-rose-200 text-[10px] font-bold">삭제</button>
        </div>
        ` : `
        <button type="button" onclick="event.stopPropagation(); window.loadFormFromItem && window.loadFormFromItem('${item.id}')" class="px-2 py-0.5 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded border border-slate-300 text-[10px] font-bold shadow-sm transition-colors">상세보기</button>
        `}
      </td>
    </tr>
  `;
}

function updateGrandSummaries(items) {
  let totalStock = 0;
  let totalArranged = 0;
  let totalAvailable = 0;
  let totalAmount = 0;

  items.forEach(it => {
    const stock = it.stock || 0;
    const arranged = it.arrangedQty || (it.orderStatus === '배정요청' || it.orderStatus === '출하준비' ? stock : 0);
    const available = Math.max(0, stock - (it.orderStatus === '정산마감' || it.orderStatus === '출하완료' ? 0 : arranged));
    const unitUsd = it.unitUsd || 0;

    totalStock += stock;
    totalArranged += arranged;
    totalAvailable += available;
    totalAmount += (unitUsd * stock);
  });

  const elCount = document.getElementById('summaryCount');
  const elStock = document.getElementById('sumTotalStock');
  const elArranged = document.getElementById('sumArrangedStock');
  const elAvailable = document.getElementById('sumAvailableStock');
  const elAmount = document.getElementById('sumTotalAmount');

  if (elCount) elCount.innerText = `(${items.length.toLocaleString()}건)`;
  if (elStock) elStock.innerText = totalStock.toLocaleString();
  if (elArranged) elArranged.innerText = totalArranged.toLocaleString();
  if (elAvailable) elAvailable.innerText = totalAvailable.toLocaleString();
  if (elAmount) {
    const totalAmountKrw = Math.round(totalAmount * 1350);
    elAmount.innerText = `₩${totalAmountKrw.toLocaleString()} ($${totalAmount.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })})`;
  }
}

let currentPage = 1;
let pageSize = 50;
let lastFilteredItems = [];
let lastActiveTab = 'sales';
let lastCanEdit = false;
let lastOnEdit = null;
let lastOnDelete = null;
let lastOnSplit = null;
let inventorySortState = { key: '', dir: '' };

const INVENTORY_SORT_EXTRACTORS = {
  kind: (it) => String(it.bizType || it.biz_type || it.kind || 'DOMESTIC'),
  cname: (it) => String(it.customerName || it.customer_name || it.cname || ''),
  sales: (it) => String(it.salesRep || it.sales_rep || it.owner || ''),
  status_sales: (it) => `${it.orderStatus || it.order_status || '보유'} ${it.salesRep || it.sales_rep || it.owner || ''}`,
  part: (it) => String(it.partName || it.part_name || ''),
  stock: (it) => Number(it.stock) || 0,
  unit_krw: (it) => Math.round((Number(it.unitUsd ?? it.unit_usd) || 0) * (Number(it.shipFx ?? it.ship_fx) || 1350)),
  amount_krw: (it) => Math.round((Number(it.stock) || 0) * (Number(it.unitUsd ?? it.unit_usd) || 0) * (Number(it.shipFx ?? it.ship_fx) || 1350)),
  entry_date: (it) => String(it.entryDate || it.entry_date || ''),
  pono: (it) => String(it.poNo || it.po_no || it.invoiceNo || it.invoice_no || '')
};

window.toggleInventorySort = (key) => {
  inventorySortState = nextSortState(inventorySortState, key);
  currentPage = 1;
  renderCurrentPage();
};

export function renderInventoryUI(items, activeTab, onEdit, onDelete, onSplit, canEdit) {
  lastFilteredItems = items || [];
  lastActiveTab = activeTab;
  lastCanEdit = canEdit;
  lastOnEdit = onEdit;
  lastOnDelete = onDelete;
  lastOnSplit = onSplit;

  const countEl = document.getElementById('itemCount');
  if (countEl) countEl.innerText = `총 ${lastFilteredItems.length.toLocaleString()}건`;
  
  // 전체 필터링된 데이터 기준 그랜드 서머리 집계
  updateGrandSummaries(lastFilteredItems);

  // 현재 페이지 렌더링
  renderCurrentPage();
  syncQuotationPermissionUI(canEdit);
}

function renderCurrentPage() {
  const sortedItems = sortTableRows(lastFilteredItems, inventorySortState, INVENTORY_SORT_EXTRACTORS);
  const total = sortedItems.length;
  const totalPages = pageSize === 'ALL' ? 1 : Math.max(1, Math.ceil(total / pageSize));
  if (currentPage > totalPages) currentPage = totalPages;
  if (currentPage < 1) currentPage = 1;

  const pagedItems = pageSize === 'ALL'
    ? sortedItems
    : sortedItems.slice((currentPage - 1) * pageSize, currentPage * pageSize);

  renderDesktopTable(pagedItems, lastActiveTab, lastOnEdit, lastOnDelete, lastOnSplit, lastCanEdit);

  // 모바일 화면(768px 미만)에서만 카드 DOM 생성하여 데스크탑 메모리 50% 절감
  if (window.innerWidth < 768) {
    renderMobileCards(pagedItems, lastActiveTab, lastOnEdit, lastOnDelete, lastOnSplit, lastCanEdit);
  } else {
    const cardBox = document.getElementById('inventoryCardContainer');
    if (cardBox) cardBox.innerHTML = '';
  }

  renderPagination(total, totalPages);
}

function renderPagination(total, totalPages) {
  const container = document.getElementById('inventoryPagination');
  if (!container) return;

  if (total === 0) {
    container.innerHTML = '';
    return;
  }

  const startIdx = pageSize === 'ALL' ? 1 : (currentPage - 1) * pageSize + 1;
  const endIdx = pageSize === 'ALL' ? total : Math.min(currentPage * pageSize, total);

  // 페이지 버튼 생성 (최대 5개 표시)
  let pageButtons = '';
  const maxButtons = 5;
  let startP = Math.max(1, currentPage - 2);
  let endP = Math.min(totalPages, startP + maxButtons - 1);
  if (endP - startP < maxButtons - 1) {
    startP = Math.max(1, endP - maxButtons + 1);
  }

  for (let p = startP; p <= endP; p++) {
    const isCurrent = (p === currentPage);
    pageButtons += `
      <button type="button" onclick="window.goToInventoryPage(${p})" 
              class="w-7 h-7 flex items-center justify-center rounded-lg text-xs font-bold transition-colors ${isCurrent ? 'bg-indigo-600 text-white shadow-xs' : 'bg-white border border-slate-200 text-slate-700 hover:bg-slate-100'}">
        ${p}
      </button>
    `;
  }

  container.innerHTML = `
    <div class="flex items-center gap-2 text-slate-500 text-[11px]">
      <span class="font-bold text-slate-800">${startIdx.toLocaleString()} - ${endIdx.toLocaleString()}</span> / 전체 <strong class="text-indigo-900 font-black">${total.toLocaleString()}</strong>건
      <span class="text-slate-300">|</span>
      <span>${currentPage} / ${totalPages} 페이지</span>
    </div>

    <div class="flex items-center gap-1.5">
      <button type="button" onclick="window.goToInventoryPage(${currentPage - 1})" 
              ${currentPage <= 1 ? 'disabled class="px-2 py-1 bg-slate-100 text-slate-400 rounded-lg text-xs cursor-not-allowed"' : 'class="px-2 py-1 bg-white border border-slate-200 hover:bg-slate-100 text-slate-700 font-bold rounded-lg text-xs transition-colors cursor-pointer"'}>
        ◀ 이전
      </button>
      
      <div class="flex items-center gap-1">
        ${pageButtons}
      </div>

      <button type="button" onclick="window.goToInventoryPage(${currentPage + 1})" 
              ${currentPage >= totalPages ? 'disabled class="px-2 py-1 bg-slate-100 text-slate-400 rounded-lg text-xs cursor-not-allowed"' : 'class="px-2 py-1 bg-white border border-slate-200 hover:bg-slate-100 text-slate-700 font-bold rounded-lg text-xs transition-colors cursor-pointer"'}>
        다음 ▶
      </button>

      <span class="text-slate-300 mx-1">|</span>

      <select id="selectPageSize" onchange="window.setInventoryPageSize(this.value)" class="bg-white border border-slate-300 rounded-lg px-2 py-1 text-[11px] font-bold text-slate-700 outline-none cursor-pointer">
        <option value="50" ${pageSize === 50 ? 'selected' : ''}>50개씩</option>
        <option value="100" ${pageSize === 100 ? 'selected' : ''}>100개씩</option>
        <option value="200" ${pageSize === 200 ? 'selected' : ''}>200개씩</option>
        <option value="ALL" ${pageSize === 'ALL' ? 'selected' : ''}>전체 (${total})</option>
      </select>
    </div>
  `;
}

window.goToInventoryPage = function(page) {
  currentPage = page;
  renderCurrentPage();

  // 🚀 테이블 내부 목록 스크롤만 최상단으로 리셋 (전체 페이지 윈도우 스크롤은 유지)
  const tableEl = document.getElementById("inventoryTableBody")?.closest(".overflow-y-auto");
  if (tableEl) tableEl.scrollTop = 0;
  const cardEl = document.getElementById("inventoryCardContainer");
  if (cardEl) cardEl.scrollTop = 0;
};

window.setInventoryPageSize = function(size) {
  pageSize = (size === 'ALL') ? 'ALL' : parseInt(size, 10);
  currentPage = 1;
  renderCurrentPage();

  const tableEl = document.getElementById("inventoryTableBody")?.closest(".overflow-y-auto");
  if (tableEl) tableEl.scrollTop = 0;
  const cardEl = document.getElementById("inventoryCardContainer");
  if (cardEl) cardEl.scrollTop = 0;
};

function renderDesktopTable(items, activeTab, onEdit, onDelete, onSplit, canEdit) {
  const thead = document.getElementById('inventoryTableHeader');
  const tbody = document.getElementById('inventoryTableBody');
  if (!thead || !tbody) return;

  renderInventoryHeaders(activeTab);

  if (items.length === 0) {
    tbody.innerHTML = `<tr><td colspan="9" class="py-8 text-center text-slate-400">조회된 데이터가 없습니다.</td></tr>`;
    return;
  }

  if (activeTab === 'sales') {
    tbody.innerHTML = items.map(item => generateLegacyMasterRow(item, canEdit)).join("");
  } else {
    tbody.innerHTML = items.map(item => generateFulfillmentRow(item, canEdit)).join("");
  }
}

function renderMobileCards(items, activeTab, onEdit, onDelete, onSplit, canEdit) {
  const container = document.getElementById('inventoryCardContainer');
  if (!container) return;

  if (items.length === 0) {
    container.innerHTML = `<div class="p-6 text-center text-xs text-slate-400 bg-white rounded-xl border border-slate-200">조회된 데이터가 없습니다.</div>`;
    return;
  }

  const isCsAdmin = (typeof canEdit !== 'undefined' && canEdit !== null) 
    ? !!canEdit 
    : (typeof window.isCsOrAdminUser === 'function' ? window.isCsOrAdminUser() : false);

  container.innerHTML = items.map(item => {
    const costKrw = Math.round(item.unitUsd * item.shipFx);
    const pono = (item.poNo || item.po_no || '').trim();
    const invNo = (item.invoiceNo || item.invoice_no || '').trim();
    const poStr = pono ? `PO: ${pono}` : (invNo && invNo.toUpperCase().startsWith('OTH') ? `실사재고 (${invNo})` : (invNo ? `INV: ${invNo}` : '-'));
    const partName = item.partName || item.part_name || '-';
    const arranged = Number(item.arrangedQty ?? item.arranged_qty) || 0;
    const avail = Math.max(0, (item.stock || 0) - arranged);

    return `
      <div class="p-2.5 bg-white rounded-xl border border-slate-200 shadow-sm space-y-1.5 active:bg-indigo-50/40 transition-colors cursor-pointer" onclick="window.loadFormFromItem && window.loadFormFromItem('${item.id}')">
        <div class="flex justify-between items-start gap-1.5">
          <div class="min-w-0 flex-1">
            <div class="flex items-center gap-1 flex-wrap">
              <span class="text-[9px] font-bold bg-slate-100 text-slate-700 px-1.5 py-0.5 rounded whitespace-nowrap">${item.maker}</span>
              <span class="text-[9px] font-mono font-bold text-slate-500 whitespace-nowrap">D/C: ${item.dateCode}</span>
              <span class="text-[9px] font-black text-indigo-700 bg-indigo-50 px-1.5 py-0.5 rounded border border-indigo-200 whitespace-nowrap">${item.kind || '내자'}</span>
              ${getFifoAgingBadgeHtml(item.entryDate || item.entry_date, item.stock)}
            </div>
            <div class="font-black text-[13px] text-slate-900 mt-0.5 break-all tracking-tight leading-snug">${partName}</div>
          </div>
          <span class="text-[9px] font-bold px-1.5 py-0.5 rounded-full shrink-0 whitespace-nowrap ${getStatusBadgeClass(item.orderStatus)}">${item.orderStatus}</span>
        </div>

        <div class="grid grid-cols-2 gap-1.5 text-xs bg-slate-50/80 p-2 rounded-lg border border-slate-100">
          <div class="min-w-0">
            <span class="text-[9px] text-slate-400 block font-semibold">계약처 / 영업</span>
            <div class="font-bold text-slate-800 text-[11px] truncate">${item.customer || '-'}</div>
            <span class="text-[10px] text-indigo-700 font-bold font-mono truncate block">영업: ${item.owner || item.sales || '-'}</span>
          </div>
          <div class="min-w-0">
            <span class="text-[9px] text-slate-400 block font-semibold">보유 / 가용 재고</span>
            <div class="font-black text-slate-900 text-[11px] whitespace-nowrap">${item.stock.toLocaleString()} EA</div>
            <span class="text-[10px] whitespace-nowrap ${avail > 0 ? 'text-emerald-700 font-bold' : 'text-slate-400 font-medium'}">가용: ${avail.toLocaleString()} EA</span>
          </div>
          <div class="min-w-0">
            <span class="text-[9px] text-slate-400 block font-semibold">선적 매입가</span>
            <div class="font-bold text-slate-800 text-[11px] whitespace-nowrap">₩${costKrw.toLocaleString()}</div>
            <span class="text-[10px] text-slate-500 whitespace-nowrap">($${(Number(item.unitUsd) || 0).toFixed(3)} / @${Math.round(item.shipFx || 1350)})</span>
          </div>
          <div class="min-w-0">
            <span class="text-[9px] text-slate-400 block font-semibold">발주/송장</span>
            <div class="font-bold text-slate-700 font-mono text-[10px] truncate" title="${poStr}">${poStr}</div>
          </div>
        </div>

        <div class="flex items-center justify-between gap-1 pt-1 border-t border-slate-100" onclick="event.stopPropagation()">
          <span class="text-[10px] text-indigo-600 font-bold flex items-center gap-0.5 whitespace-nowrap">
            <span>👆</span> 계산기 연동
          </span>
          <div class="flex items-center gap-1 shrink-0">
            <button type="button" onclick="event.stopPropagation(); window.openPriceHistoryModal && window.openPriceHistoryModal('${partName}')" class="px-2 py-1 bg-white hover:bg-indigo-50 text-indigo-700 rounded-lg border border-indigo-200 text-[10px] font-bold shadow-2xs cursor-pointer whitespace-nowrap">
              📈 이력
            </button>
            ${isCsAdmin ? `
              <button type="button" onclick="event.stopPropagation(); window.handleStockToOrder && window.handleStockToOrder('${item.id}')" class="px-2 py-1 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-[10px] font-bold shadow-2xs cursor-pointer whitespace-nowrap">
                📦 수주
              </button>
              <button type="button" onclick="event.stopPropagation(); window.handleDeleteItem && window.handleDeleteItem('${item.id}')" class="px-2 py-1 bg-rose-50 hover:bg-rose-100 text-rose-700 rounded-lg border border-rose-200 text-[10px] font-bold shadow-2xs cursor-pointer whitespace-nowrap">
                🗑️
              </button>
            ` : ''}
          </div>
        </div>
      </div>
    `;
  }).join('');
}

function getFifoAgingBadgeHtml(rawDate, stockQty) {
  if (!rawDate || rawDate === '-' || (Number(stockQty) || 0) <= 0) return '';
  const dtStr = String(rawDate).slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dtStr)) return '';
  const days = Math.floor((Date.now() - new Date(dtStr).getTime()) / 86400000);
  if (days >= 365) {
    return `<span class="ml-1 px-1 py-0.2 rounded text-[9px] font-black bg-rose-100 text-rose-800 border border-rose-300 whitespace-nowrap" title="입고 후 ${days}일 경과 — 선입선출(FIFO) 최우선 소진 권장">🔥 ${Math.floor(days / 365)}년+ FIFO</span>`;
  }
  if (days >= 180) {
    return `<span class="ml-1 px-1 py-0.2 rounded text-[9px] font-bold bg-orange-100 text-orange-800 border border-orange-300 whitespace-nowrap" title="입고 후 ${days}일 경과 — 선입선출(FIFO) 우선 소진 권장">⏳ ${days}일</span>`;
  }
  if (days >= 90) {
    return `<span class="ml-1 px-1 py-0.2 rounded text-[9px] font-bold bg-amber-50 text-amber-800 border border-amber-300 whitespace-nowrap" title="입고 후 ${days}일 경과">${days}일</span>`;
  }
  return '';
}

function getStatusBadgeClass(status) {
  switch (status) {
    case '배정요청': return 'bg-amber-100 text-amber-800';
    case '출하준비': return 'bg-blue-100 text-blue-800';
    case '출하완료': return 'bg-indigo-100 text-indigo-800';
    case '정산마감': return 'bg-emerald-100 text-emerald-800';
    case '출하보류': return 'bg-red-100 text-red-800';
    case '무상지원': return 'bg-purple-100 text-purple-800';
    default: return 'bg-slate-100 text-slate-700';
  }
}

export const renderInventoryList = renderInventoryUI;

window.togglePrecisionMode = function(checked) {
  window.isPrecisionMode = !!checked;
  const searchInput = document.getElementById('searchInput');
  if (searchInput) {
    searchInput.dispatchEvent(new Event('input', { bubbles: true }));
  } else if (typeof window.loadAndRenderInventory === 'function') {
    window.loadAndRenderInventory();
  }
};

/**
 * 📦 재고 목록에서 해당 품목으로 수주 및 출하 등록 진행 (CS / 관리자 전용)
 */
export function handleStockToOrder(itemId) {
  // 1. 권한 확인: CS 및 관리자만 가능
  const canEdit = (typeof window.isCsOrAdminUser === 'function') ? window.isCsOrAdminUser() : false;
  if (!canEdit) {
    alert("⚠️ [수주 및 출하 등록 권한 제한]\n\n세일즈(영업) 계정은 견적 계산 및 조회만 가능하며, 수주·출하 등록은 CS 및 관리자 권한 계정(CS Master / Admin)만 가능합니다.\n\n수주 및 출하 등록이 필요하신 경우 CS 담당자에게 문의해 주세요.");
    return;
  }

  const item = getCachedItem(itemId);
  if (!item) {
    alert("품목 정보를 찾을 수 없습니다.");
    return;
  }

  const part = item.partName || item.part_name || '-';
  const mfg = item.maker || '-';
  const stock = Number(item.stock) || 0;
  const unitUsd = Number(item.unitUsd ?? item.unit_usd) || 0;
  const shipFx = Number(item.shipFx ?? item.ship_fx) || 1350;

  const confirmMsg = 
    `[📦 재고 ➔ 수주/출하 등록 전환]\n\n` +
    `• 품번(Part#): ${part}\n` +
    `• 제조사: ${mfg}\n` +
    `• 보유재고: ${stock.toLocaleString()} EA\n` +
    `• 매입원가: $${unitUsd.toFixed(3)} (₩${Math.round(unitUsd * shipFx).toLocaleString()})\n\n` +
    `해당 재고 품목으로 수주 및 출하 등록을 진행하시겠습니까?`;

  if (!confirm(confirmMsg)) return;

  // 2. Tab 2 (수주·출하 관리)로 이동
  const tabFulfillment = document.getElementById('tabFulfillment');
  if (tabFulfillment) {
    tabFulfillment.click();
  }

  // 3. 폼에 재고 정보 자동 주입
  setTimeout(() => {
    if (typeof window.resetCurrentForm === 'function') {
      window.resetCurrentForm();
    }

    const setVal = (id, val) => {
      const el = document.getElementById(id);
      if (el) el.value = (val !== null && val !== undefined) ? val : '';
    };

    setVal('inputPartName', part);
    setVal('inputStock', (typeof window.formatNumberWithMask === 'function') ? window.formatNumberWithMask(stock, 0) : stock);
    setVal('inputUsd', (typeof window.formatNumberWithMask === 'function') ? window.formatNumberWithMask(unitUsd, 4) : unitUsd);
    setVal('inputShipFx', (typeof window.formatNumberWithMask === 'function') ? window.formatNumberWithMask(shipFx, 0) : shipFx);
    setVal('inputDateCode', item.dateCode || item.date_code || '');
    setVal('inputApplication', item.application || '');
    setVal('selectBizType', item.bizType || item.biz_type || 'DOMESTIC');

    if (item.customer && !/bigshine/i.test(item.customer)) {
      setVal('inputCustomer', item.customer);
      setVal('inputRealCustomer', item.realCustomer || item.real_customer || item.customer);
    }

    if (typeof window.setSelectValue === 'function') {
      window.setSelectValue('selectMaker', 'inputCustomMaker', mfg, '__CUSTOM_MAKER__');
      window.setSelectValue('selectOwner', 'inputCustomOwner', item.owner || '', '__CUSTOM_OWNER__');
    }

    // 타이틀 및 배너 표시
    const titleEl = document.getElementById('selectedPartTitle');
    if (titleEl) {
      titleEl.innerText = `📦 신규 수주 등록: [${mfg}] ${part} (보유재고: ${stock.toLocaleString()} EA)`;
    }

    // 폼 아코디언 펼치기
    if (typeof window.toggleFormSection === 'function') {
      window.toggleFormSection(true);
    }

    // 수주 폼 위치로 스크롤
    const formSection = document.getElementById('formSection');
    if (formSection) {
      formSection.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }

    // 알림 배너 표출
    const banner = document.getElementById('editingBanner');
    const bannerText = document.getElementById('editingBannerText');
    if (banner && bannerText) {
      banner.className = "p-3 bg-emerald-50 border border-emerald-300 rounded-xl text-emerald-950 text-xs flex items-center justify-between shadow-xs mb-3";
      bannerText.innerHTML = `
        <div class="flex items-center gap-2">
          <span class="text-base">📦</span>
          <div>
            <strong>재고 품목 신규 수주 등록:</strong> [${mfg}] ${part} (보유재고: ${stock.toLocaleString()} EA)
            <div class="text-[11px] text-emerald-700">고객사(CNAME), 수주수량, 판매단가(Sold Price)를 입력한 뒤 저장하세요.</div>
          </div>
        </div>
      `;
      banner.classList.remove('hidden');
    }
  }, 120);
}
window.handleStockToOrder = handleStockToOrder;
window.getCachedItem = getCachedItem;
export function getLastFilteredItems() {
  return lastFilteredItems;
}
window.getLastFilteredItems = getLastFilteredItems;
