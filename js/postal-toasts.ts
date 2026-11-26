import { createToaster, type ToastType } from '../components/widgets/toast/toast.ts';

const _toaster = createToaster({ containerId: 'postal-toast-container' });

/**
 * Muestra un toast de notificación.
 * @param type - Tipo de toast ('info' | 'success' | 'warning' | 'error').
 * @param duration - Duración en ms antes de auto-eliminar (default 4000).
 */
export function showToast(message: string, type?: ToastType, duration?: number) {
    _toaster.show(message, type || 'info', duration);
}
