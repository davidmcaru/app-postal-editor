interface Window {
    // jsPDF entra por npm, y js/postal-libs.ts lo deja aquí, que es donde lo busca postal-export
    jspdf?: { jsPDF: typeof import('jspdf').jsPDF };

    // Legacy IE clipboard (fallback en el handler de pegado de postal-sections-edit).
    clipboardData?: DataTransfer;

    // Datos de plantillas (los rellenan los tpl-*.js antes de postal-ui-templates). Su forma
    // es externa/dinámica (data JS sin tipar) → valores `any` acotados a este boundary.
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    POSTAL_TEMPLATES?: { ES: Record<string, any>; JA: Record<string, any> };
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    POSTAL_TEMPLATE_META?: Record<string, any>;
}
