(function () {
    'use strict';
    const T = (window.POSTAL_TEMPLATES = window.POSTAL_TEMPLATES || { ES: {}, JA: {} });
    const M = (window.POSTAL_TEMPLATE_META = window.POSTAL_TEMPLATE_META || {});

    Object.assign(T.ES, {
        'v-primavera': {
            label: 'Primavera',
            page: {
                bgColor: '#fcf4f6',
                size: 'a5',
                orientation: 'portrait',
                imageFilter1: 'none',
                imageFilter2: 'none',
                marginTop: 14,
                marginBottom: 14,
                marginLeft: 61,
                marginRight: 12,
            },
            fontSize: {
                title: 27,
                subtitle: 15.5,
                paragraph: 13,
                signature: 13,
            },
            fontFamily: "'Playfair Display', serif",
            colors: {
                title: '#8c4a5e',
                subtitle: '#b06a80',
                paragraph: '#5a4048',
                signature: '#8c4a5e',
            },
            lines: {
                titleColor: '#e3b8c6',
                titleWidth: 3,
                subtitleColor: '#e3b8c6',
                subtitleWidth: 0,
            },
            spacing: {
                lineHeight: 1.45,
                subtitleSpacing: 7,
                paragraphMargin: 8,
                signatureTopSpacing: 14,
            },
            gallery1: 'cho',
            gallery2: 'Estacion-Sakura-02',
            layers: {
                show1: true,
                show2: true,
                order: 'normal',
                svg1: {
                    scale: 70,
                    posX: 103,
                    posY: 0,
                    rotation: 0,
                    opacity: 20,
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
                    content: 'Despierta la primavera',
                    visible: true,
                    bold: true,
                    fixed: 'top',
                    placeholder: 'Título',
                },
                {
                    type: 'subtitle',
                    content: 'El año vuelve a florecer',
                    visible: true,
                    bold: true,
                    placeholder: 'Subtítulo',
                },
                {
                    type: 'paragraph',
                    content:
                        'La luz se vuelve dorada, los almendros se atreven los primeros y el aire entero huele a promesa.',
                    visible: true,
                    bold: false,
                    placeholder: 'Texto del párrafo...',
                },
                {
                    type: 'paragraph',
                    content:
                        'Que esta estación siembre en ti todo lo que mereces recoger: sonrisas, calma y algún sueño nuevo.',
                    visible: true,
                    bold: false,
                    placeholder: 'Texto del párrafo...',
                },
                {
                    type: 'signature',
                    content: ['Entre pétalos,', 'Tu nombre'],
                    visible: true,
                    bold: false,
                    placeholder: ['Despedida', 'Firma'],
                },
            ],
        },
    });

    Object.assign(T.JA, {
        'v-primavera': {
            label: 'Primavera',
            page: {
                bgColor: '#fcf4f6',
                size: 'a5',
                orientation: 'portrait',
                imageFilter1: 'none',
                imageFilter2: 'none',
                marginTop: 14,
                marginBottom: 14,
                marginLeft: 57,
                marginRight: 8,
            },
            fontSize: {
                title: 21,
                subtitle: 12.5,
                paragraph: 11,
                signature: 11,
            },
            fontFamily: "'Shippori Mincho', serif",
            colors: {
                title: '#8c4a5e',
                subtitle: '#b06a80',
                paragraph: '#5a4048',
                signature: '#8c4a5e',
            },
            lines: {
                titleColor: '#e3b8c6',
                titleWidth: 3,
                subtitleColor: '#e3b8c6',
                subtitleWidth: 1,
            },
            spacing: {
                lineHeight: 1.4,
                subtitleSpacing: 3,
                paragraphMargin: 3,
                signatureTopSpacing: 5,
            },
            gallery1: 'cho',
            gallery2: 'Estacion-Sakura-02',
            layers: {
                show1: true,
                show2: true,
                order: 'normal',
                svg1: {
                    scale: 70,
                    posX: 103,
                    posY: 0,
                    rotation: 0,
                    opacity: 20,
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
                    content: '春が目を覚ます',
                    visible: true,
                    bold: true,
                    fixed: 'top',
                    placeholder: 'タイトル',
                },
                {
                    type: 'subtitle',
                    content: '一年がまた花ひらく',
                    visible: true,
                    bold: true,
                    placeholder: 'サブタイトル',
                },
                {
                    type: 'paragraph',
                    content: '光は金色に変わり、梅がいちばんに咲き、空気は約束の匂いがする。',
                    visible: true,
                    bold: false,
                    placeholder: '段落のテキスト...',
                },
                {
                    type: 'paragraph',
                    content:
                        'この季節が、あなたが受け取るべきものを蒔いてくれますように。笑顔と、静けさと、新しい夢を。',
                    visible: true,
                    bold: false,
                    placeholder: '段落のテキスト...',
                },
                {
                    type: 'signature',
                    content: ['花びらの中から、[あなたの名前]', ''],
                    visible: true,
                    bold: false,
                    placeholder: ['結び', '署名'],
                },
            ],
        },
    });

    Object.assign(M, {
        'v-primavera': {
            icon: '🌸',
            group: 'nat-v',
        },
    });
})();
