// Перетаскивание вкладок листов: между книгами и на рабочую область.
export const SHEET_DRAG_TYPE = "application/x-dxf-sheet";
// Перетаскивается ли сейчас вкладка (в dragover данные недоступны, только тип).
export const isSheetDrag = (e) => Array.from(e.dataTransfer?.types || []).includes(SHEET_DRAG_TYPE);
export const draggedSheets = (e) => (e.dataTransfer?.getData(SHEET_DRAG_TYPE) || "").split(",").filter(Boolean);
