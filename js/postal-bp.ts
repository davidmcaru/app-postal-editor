import { getBp, isMobile, isDesktop } from '../components/core/breakpoint/get-bp.ts';

export const PostalBp = {
    get: getBp,
    isMobile,
    isDesktop,
};
