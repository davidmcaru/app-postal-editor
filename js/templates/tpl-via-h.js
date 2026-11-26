(function () {
    'use strict';
    const T = (window.POSTAL_TEMPLATES = window.POSTAL_TEMPLATES || { ES: {}, JA: {} });
    const M = (window.POSTAL_TEMPLATE_META = window.POSTAL_TEMPLATE_META || {});

    Object.assign(T.ES, {
        'h-oceano': {
            label: 'Océano',
            page: {
                bgColor: '#e6f0f5',
                size: 'a5',
                orientation: 'landscape',
                imageFilter: 'none',
                marginTop: 14,
                marginBottom: 16,
                marginLeft: 56,
                marginRight: 24,
            },
            fontSize: {
                title: 32,
                subtitle: 18,
                paragraph: 16,
                signature: 16,
            },
            fontFamily: "'Dancing Script', cursive",
            colors: {
                title: '#014b83',
                subtitle: '#01579b',
                paragraph: '#2b74ab',
                signature: '#01579b',
            },
            lines: {
                titleColor: '#75acd7',
                titleWidth: 3,
                subtitleColor: '#75acd7',
                subtitleWidth: 0,
            },
            spacing: {
                lineHeight: 1.45,
                subtitleSpacing: 6,
                paragraphMargin: 6,
                signatureTopSpacing: 0,
            },
            gallery1: 'nami2',
            gallery2: 'Pinguino-01',
            layers: {
                show1: true,
                show2: true,
                order: 'normal',
                svg1: {
                    scale: 125,
                    posX: 8,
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
                    content: 'Ecos del mar',
                    visible: true,
                    bold: true,
                    fixed: 'top',
                    placeholder: 'Título',
                },
                {
                    type: 'subtitle',
                    content: 'La calma de la inmensidad',
                    visible: true,
                    bold: true,
                    placeholder: 'Subtítulo',
                },
                {
                    type: 'paragraph',
                    content:
                        'Hay una calma antigua en el vaivén de las olas, un idioma sin palabras que solo el mar sabe pronunciar.',
                    visible: true,
                    bold: false,
                    placeholder: 'Texto del párrafo...',
                },
                {
                    type: 'paragraph',
                    content:
                        'En esta quietud azul uno aprende a respirar de nuevo, a dejarse llevar por la corriente y a encontrar la verdadera paz en el silencio.',
                    visible: true,
                    bold: false,
                    placeholder: 'Texto del párrafo...',
                },
                {
                    type: 'signature',
                    content: ['Con la marea a favor,', 'Tu nombre'],
                    visible: true,
                    bold: false,
                    placeholder: ['Despedida', 'Firma'],
                },
            ],
        },
    });

    Object.assign(T.JA, {
        'h-oceano': {
            label: 'Océano',
            page: {
                bgColor: '#e6f0f5',
                size: 'a5',
                orientation: 'landscape',
                imageFilter: 'none',
                marginTop: 20,
                marginBottom: 16,
                marginLeft: 52,
                marginRight: 20,
            },
            fontSize: {
                title: 36,
                subtitle: 20,
                paragraph: 15,
                signature: 15,
            },
            fontFamily: "'Yuji Syuku', serif",
            colors: {
                title: '#014b83',
                subtitle: '#01579b',
                paragraph: '#2b74ab',
                signature: '#01579b',
            },
            lines: {
                titleColor: '#75acd7',
                titleWidth: 3,
                subtitleColor: '#75acd7',
                subtitleWidth: 3,
            },
            spacing: {
                lineHeight: 1.55,
                subtitleSpacing: 8,
                paragraphMargin: 6,
                signatureTopSpacing: 6,
            },
            gallery1: 'nami2',
            gallery2: 'Pinguino-01',
            layers: {
                show1: true,
                show2: true,
                order: 'normal',
                svg1: {
                    scale: 125,
                    posX: 8,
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
                    content: '海のこだま',
                    visible: true,
                    bold: true,
                    fixed: 'top',
                    placeholder: 'タイトル',
                },
                {
                    type: 'subtitle',
                    content: '果てしなき静けさ',
                    visible: true,
                    bold: true,
                    placeholder: 'サブタイトル',
                },
                {
                    type: 'paragraph',
                    content:
                        '波の揺らぎには古（いにしえ）からの静けさがあり、海だけが語ることのできる言葉なき言語がある。',
                    visible: true,
                    bold: false,
                    placeholder: '段落のテキスト...',
                },
                {
                    type: 'paragraph',
                    content:
                        'この青い静寂の中で、人は再び呼吸することを学び、流れに身を任せ、沈黙の中に真の安らぎを見出すのだ。',
                    visible: true,
                    bold: false,
                    placeholder: '段落のテキスト...',
                },
                {
                    type: 'signature',
                    content: ['追い潮に乗って、[あなたの名前]', ''],
                    visible: true,
                    bold: false,
                    placeholder: ['結び', '署名'],
                },
            ],
        },
    });

    Object.assign(M, {
        'h-oceano': {
            icon: '🌊',
            group: 'via-h',
        },
    });
})();
