(function () {
    'use strict';
    const T = (window.POSTAL_TEMPLATES = window.POSTAL_TEMPLATES || { ES: {}, JA: {} });
    const M = (window.POSTAL_TEMPLATE_META = window.POSTAL_TEMPLATE_META || {});

    Object.assign(T.ES, {
        'h-bosque': {
            label: 'Bosque',
            page: {
                bgColor: '#e9f0e6',
                size: 'a5',
                orientation: 'landscape',
                imageFilter: 'none',
                marginTop: 12,
                marginBottom: 10,
                marginLeft: 54,
                marginRight: 40,
            },
            fontSize: {
                title: 26,
                subtitle: 14,
                paragraph: 12,
                signature: 12,
            },
            fontFamily: "'Noto Serif', serif",
            colors: {
                title: '#2f5233',
                subtitle: '#3f6b42',
                paragraph: '#2c3a2b',
                signature: '#2f5233',
            },
            lines: {
                titleColor: '#5a8a4f',
                titleWidth: 2,
                subtitleColor: '#5a8a4f',
                subtitleWidth: 0,
            },
            spacing: {
                lineHeight: 1.55,
                subtitleSpacing: 6,
                paragraphMargin: 4,
                signatureTopSpacing: 6,
            },
            gallery1: 'matsu',
            gallery2: 'Wakayama-Koya-02',
            layers: {
                show1: true,
                show2: true,
                order: 'normal',
                svg1: {
                    scale: 100,
                    posX: 175,
                    posY: 0,
                    rotation: 0,
                    opacity: 30,
                },
                svg2: {
                    scale: 100,
                    posX: 0,
                    posY: 0,
                    rotation: 0,
                    opacity: 100,
                },
            },
            sections: [
                {
                    type: 'title',
                    content: 'El silencio de Koya',
                    visible: true,
                    bold: true,
                    fixed: 'top',
                    placeholder: 'Título',
                },
                {
                    type: 'subtitle',
                    content: 'Un sendero entre cedros milenarios',
                    visible: true,
                    bold: true,
                    placeholder: 'Subtítulo',
                },
                {
                    type: 'paragraph',
                    content:
                        'Hay lugares donde el tiempo parece detenerse por completo. Bajo la sombra de estos gigantes, el musgo guarda historias antiguas, el aire se vuelve más denso y el mundo exterior desaparece.',
                    visible: true,
                    bold: false,
                    placeholder: 'Texto del párrafo...',
                },
                {
                    type: 'paragraph',
                    content:
                        'Caminar por el monte Koya es una invitación a mirar hacia dentro, a dejar atrás el ruido y a reconectar con lo esencial. Que esta paz milenaria te alcance estés donde estés.',
                    visible: true,
                    bold: false,
                    placeholder: 'Texto del párrafo...',
                },
                {
                    type: 'signature',
                    content: ['Desde el corazón del bosque,', 'Tu nombre'],
                    visible: true,
                    bold: false,
                    placeholder: ['Despedida', 'Firma'],
                },
            ],
        },
    });

    Object.assign(T.JA, {
        'h-bosque': {
            label: 'Bosque',
            page: {
                bgColor: '#e9f0e6',
                size: 'a5',
                orientation: 'landscape',
                imageFilter: 'none',
                marginTop: 12,
                marginBottom: 12,
                marginLeft: 56,
                marginRight: 38,
            },
            fontSize: {
                title: 28,
                subtitle: 14,
                paragraph: 13,
                signature: 13,
            },
            fontFamily: "'Noto Serif JP', serif",
            colors: {
                title: '#2f5233',
                subtitle: '#3f6b42',
                paragraph: '#2c3a2b',
                signature: '#2f5233',
            },
            lines: {
                titleColor: '#5a8a4f',
                titleWidth: 3,
                subtitleColor: '#5a8a4f',
                subtitleWidth: 3,
            },
            spacing: {
                lineHeight: 1.45,
                subtitleSpacing: 6,
                paragraphMargin: 6,
                signatureTopSpacing: 8,
            },
            gallery1: 'matsu',
            gallery2: 'Wakayama-Koya-02',
            layers: {
                show1: true,
                show2: true,
                order: 'normal',
                svg1: {
                    scale: 100,
                    posX: 175,
                    posY: 0,
                    rotation: 0,
                    opacity: 30,
                },
                svg2: {
                    scale: 100,
                    posX: 0,
                    posY: 0,
                    rotation: 0,
                    opacity: 100,
                },
            },
            sections: [
                {
                    type: 'title',
                    content: '<b>高野の静寂</b>',
                    visible: true,
                    bold: true,
                    fixed: 'top',
                    placeholder: 'タイトル',
                },
                {
                    type: 'subtitle',
                    content: '千年杉の間の小道',
                    visible: true,
                    bold: true,
                    placeholder: 'サブタイトル',
                },
                {
                    type: 'paragraph',
                    content:
                        '時が完全に止まってしまったかのように感じられる場所がある。この巨木たちの影で、苔は古（いにしえ）の物語を抱き、空気は濃密になり、外界は姿を消す。',
                    visible: true,
                    bold: false,
                    placeholder: '段落のテキスト...',
                },
                {
                    type: 'paragraph',
                    content:
                        '高野山を歩くことは、内なる自分を見つめ直し、喧騒を離れ、本当に大切なものと再び繋がるための誘い（いざない）である。あなたがどこにいても、この千年の安らぎが届きますように。',
                    visible: true,
                    bold: false,
                    placeholder: '段落のテキスト...',
                },
                {
                    type: 'signature',
                    content: ['森の奥深くから、[あなたの名前]', ''],
                    visible: true,
                    bold: false,
                    placeholder: ['結び', '署名'],
                },
            ],
        },
    });

    Object.assign(M, {
        'h-bosque': {
            icon: '🌲',
            group: 'nat-h',
        },
    });
})();
