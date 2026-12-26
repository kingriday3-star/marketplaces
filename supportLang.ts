// Support AI language detection + localised core answers.
// Reply in the language the customer writes in (per message).

// Reply in the language the customer writes in (per message).
export const detectReplyLang = (text: string, hint?: string): string => {
  if (/[\u0980-\u09FF]/.test(text)) return 'bn';
  if (/[\u0900-\u097F]/.test(text)) return 'hi';
  if (/[\u0600-\u06FF]/.test(text)) return /[ےھٹڈڑچپگ]/.test(text) ? 'ur' : 'ar';
  if (/[\u0B80-\u0BFF]/.test(text)) return 'ta';
  if (/[\u0C00-\u0C7F]/.test(text)) return 'te';
  if (/[\u0C80-\u0CFF]/.test(text)) return 'kn';
  if (/[\u0D00-\u0D7F]/.test(text)) return 'ml';
  if (/[\u0A80-\u0AFF]/.test(text)) return 'gu';
  if (/[\u0A00-\u0A7F]/.test(text)) return 'pa';
  if (/[\u0B00-\u0B7F]/.test(text)) return 'or';
  if (/[\u0D80-\u0DFF]/.test(text)) return 'si';
  if (/[\u0E00-\u0E7F]/.test(text)) return 'th';
  if (/[\u0E80-\u0EFF]/.test(text)) return 'lo';
  if (/[\u1780-\u17FF]/.test(text)) return 'km';
  if (/[\u1000-\u109F]/.test(text)) return 'my';
  if (/[\u0590-\u05FF]/.test(text)) return 'he';
  if (/[\u0370-\u03FF]/.test(text)) return 'el';
  if (/[\u0400-\u04FF]/.test(text)) return /[іїєґ]/i.test(text) ? 'uk' : 'ru';
  if (/[\u3040-\u30FF]/.test(text)) return 'ja';
  if (/[\uAC00-\uD7AF]/.test(text)) return 'ko';
  if (/[\u4E00-\u9FFF]/.test(text)) return 'zh';
  if (/[\u0530-\u058F]/.test(text)) return 'hy';
  if (/[\u10A0-\u10FF]/.test(text)) return 'ka';
  if (/[\u1200-\u137F]/.test(text)) return 'am';
  const low = ` ${text.toLowerCase()} `;
  if (/\b(kivabe|kotodine|chai|hobe|ache|kobe|keno|bolen|janaben|pathaben|pathano|lagbe|korsi|pabo|diben|niben|asbe|jabe|valo|bhalo|khujchi|dhakar|baire|deya|dewa|amar|hello bhai)\b/.test(low)) return 'bn-latn';
  if (/\b(hola|gracias|precio|envio|envío|quiero|cuanto|cuánto|entrega|reembolso)\b/.test(low)) return 'es';
  if (/\b(bonjour|merci|prix|livraison|combien|remboursement)\b/.test(low)) return 'fr';
  if (/\b(hallo|danke|preis|lieferung|wie viel|rückerstattung)\b/.test(low)) return 'de';
  if (/\b(olá|obrigado|preço|entrega|quanto|reembolso)\b/.test(low)) return 'pt';
  if (/\b(ciao|grazie|prezzo|consegna|quanto|rimborso)\b/.test(low)) return 'it';
  if (/\b(merhaba|teşekkür|fiyat|teslimat|iade|kaç)\b/.test(low)) return 'tr';
  if (/\b(halo|terima kasih|harga|pengiriman|berapa|pengembalian)\b/.test(low)) return 'id';
  if (/\b(xin chào|cảm ơn|giá|giao hàng|bao nhiêu|hoàn tiền)\b/.test(low)) return 'vi';
  if (/\b(cześć|dziękuję|cena|dostawa|ile|zwrot)\b/.test(low)) return 'pl';
  if (/\b(hej|tack|pris|leverans|hur mycket|återbetalning)\b/.test(low)) return 'sv';
  // Short/ambiguous message: use the language selected in the app (109 languages).
  const h = (hint || '').toLowerCase().split(/[-_]/)[0];
  if (h && /^[a-z]{2,3}$/.test(h)) return h;
  return 'en';
};
export const langNameFor = (replyLang: string): string => {
  try {
    const name = new Intl.DisplayNames(['en'], { type: 'language' }).of(replyLang === 'bn-latn' ? 'bn' : replyLang);
    if (name) return replyLang === 'bn-latn' ? 'Roman Bengali (Banglish, Latin script)' : name;
  } catch { /* fall through */ }
  return ({ bn: 'Bengali', en: 'English', ar: 'Arabic', hi: 'Hindi', ur: 'Urdu' } as Record<string, string>)[replyLang] || 'English';
};
// Localised core answers: Arabic, Hindi, Urdu, Roman Bangla.
export const localizedTemplates = (cfg: { bkashNumber?: string; nagadNumber?: string; supportPhone: string; supportWhatsapp: string }): Record<string, Record<string, string>> => ({
  ar: {
    refund: '↩️ سياسة الاسترداد:\n• تحتاج رقم الطلب ووصف المشكلة.\n• الاسترداد = سعر المنتج ناقص 30% (تستلم 70%).\n• مثال: منتج بسعر 1000৳ يُسترد منه 700৳.\n• قدّم الطلب من قسم الاسترداد برقم الطلب والمشكلة.',
    cod: '✅ نعم، الدفع عند الاستلام متاح. ادفع بعد استلام الطرد وفحصه.',
    delivery: '🚚 نعم، نوصل إلى جميع أنحاء بنغلاديش خلال 2–5 أيام عمل. داخل دكا 60৳، غازيبور/نارايانغانج 100৳، وبقية المناطق 120৳. التوصيل مجاني للطلبات 1500৳ أو أكثر، وتظهر الرسوم عند إتمام الطلب.',
    payment: `💳 نقبل bKash وNagad. عند الدفع سترى بالضبط إلى أي رقم وكم ترسل — تذهب الأموال إلى bKash صاحب المنتج، وتظهر نسبة الإدارة بشكل منفصل. ثم أدخل رقمك وTrxID.\nمتجر bKash: ${cfg.bkashNumber || '-'} · Nagad: ${cfg.nagadNumber || '-'}`,
    offers: '🏷️ لا يوجد نظام كوبونات أو هدايا. الأسعار المخفضة تظهر على المنتجات، والتوصيل مجاني للطلبات 1500৳ أو أكثر.',
    greeting: 'مرحبًا! 👋 أهلًا بك في Market places. أخبرني ما المنتج الذي تبحث عنه، أو اسأل عن التوصيل أو الدفع أو الاسترداد.',
    fallback: `عذرًا، لا أعرف ذلك / لا أستطيع الإجابة. لن أخمن. 🙏\nيمكنك السؤال عن منتج بالاسم، أو عن التوصيل والدفع عند الاستلام وbKash/Nagad والاسترداد.\nللتحدث مع إنسان: ${cfg.supportPhone} · WhatsApp: ${cfg.supportWhatsapp}`
  },
  hi: {
    refund: '↩️ रिफंड नियम:\n• ऑर्डर नंबर और समस्या का विवरण चाहिए।\n• रिफंड = प्रोडक्ट की कीमत − 30% (आपको 70% मिलेगा)।\n• उदाहरण: 1000৳ के प्रोडक्ट पर 700৳ रिफंड।\n• रिफंड सेक्शन में ऑर्डर नंबर और समस्या लिखकर आवेदन करें।',
    cod: '✅ हाँ, कैश ऑन डिलीवरी उपलब्ध है। पार्सल मिलने और जाँचने के बाद भुगतान करें।',
    delivery: '🚚 हाँ, पूरे बांग्लादेश में 2–5 कार्यदिवस में डिलीवरी होती है। ढाका के अंदर 60৳, गाज़ीपुर/नारायणगंज 100৳, अन्य जिलों में 120৳। 1500৳ या अधिक के ऑर्डर पर डिलीवरी मुफ़्त है; चार्ज चेकआउट पर दिखेगा।',
    payment: `💳 bKash और Nagad स्वीकार हैं। चेकआउट पर दिखेगा किस नंबर पर कितना भेजना है — पैसा प्रोडक्ट मालिक के अपने bKash में जाएगा, एडमिन प्रतिशत अलग दिखेगा। फिर अपना नंबर और TrxID दें।\nदुकान bKash: ${cfg.bkashNumber || '-'} · Nagad: ${cfg.nagadNumber || '-'}`,
    offers: '🏷️ कूपन या गिफ्ट सिस्टम नहीं है। छूट वाली कीमत प्रोडक्ट पर दिखती है, 1500৳ या अधिक के ऑर्डर पर डिलीवरी मुफ़्त है।',
    greeting: 'नमस्ते! 👋 Market places में स्वागत है। बताइए कौन सा प्रोडक्ट चाहिए, या डिलीवरी, पेमेंट या रिफंड के बारे में पूछें।',
    fallback: `माफ़ कीजिए, यह मैं नहीं जानता / नहीं कर सकता। मैं अनुमान नहीं लगाऊँगा। 🙏\nप्रोडक्ट का नाम लिखकर पूछें, या डिलीवरी, कैश ऑन डिलीवरी, bKash/Nagad पेमेंट और रिफंड के बारे में पूछें।\nइंसान से बात के लिए: ${cfg.supportPhone} · WhatsApp: ${cfg.supportWhatsapp}`
  },
  ur: {
    refund: '↩️ رقم واپسی کا اصول:\n• آرڈر نمبر اور مسئلے کی تفصیل چاہیے۔\n• رقم واپسی = پروڈکٹ کی قیمت − 30% (آپ کو 70% ملے گا)۔\n• مثال: 1000৳ کے پروڈکٹ پر 700৳ واپس۔\n• رقم واپسی کے حصے میں آرڈر نمبر اور مسئلہ لکھ کر درخواست دیں۔',
    cod: '✅ جی ہاں، کیش آن ڈیلیوری دستیاب ہے۔ پارسل ملنے اور چیک کرنے کے بعد ادائیگی کریں۔',
    delivery: '🚚 جی ہاں، پورے بنگلہ دیش میں 2–5 کاروباری دنوں میں ڈیلیوری ہوتی ہے۔ ڈھاکا کے اندر 60৳، غازی پور/نارائن گنج 100৳، دیگر اضلاع میں 120৳۔ 1500৳ یا زیادہ کے آرڈر پر ڈیلیوری مفت ہے؛ چارج چیک آؤٹ پر نظر آئے گا۔',
    payment: `💳 bKash اور Nagad قبول ہیں۔ چیک آؤٹ پر نظر آئے گا کس نمبر پر کتنا بھیجنا ہے — رقم پروڈکٹ مالک کے اپنے bKash میں جائے گی، ایڈمن فیصد الگ نظر آئے گا۔ پھر اپنا نمبر اور TrxID دیں۔\nدکان bKash: ${cfg.bkashNumber || '-'} · Nagad: ${cfg.nagadNumber || '-'}`,
    offers: '🏷️ کوپن یا گفٹ سسٹم نہیں ہے۔ رعایت والی قیمت پروڈکٹ پر نظر آتی ہے، 1500৳ یا زیادہ کے آرڈر پر ڈیلیوری مفت ہے۔',
    greeting: 'السلام علیکم! 👋 Market places میں خوش آمدید۔ بتائیں کون سا پروڈکٹ چاہیے، یا ڈیلیوری، ادائیگی یا رقم واپسی کے بارے میں پوچھیں۔',
    fallback: `معذرت، یہ میں نہیں جانتا / نہیں کر سکتا۔ میں اندازہ نہیں لگاؤں گا۔ 🙏\nپروڈکٹ کا نام لکھ کر پوچھیں، یا ڈیلیوری، کیش آن ڈیلیوری، bKash/Nagad ادائیگی اور رقم واپسی کے بارے میں پوچھیں۔\nانسان سے بات کے لیے: ${cfg.supportPhone} · WhatsApp: ${cfg.supportWhatsapp}`
  },
  'bn-latn': {
    refund: '↩️ Refund er niyom:\n• Order number ar ki somossa hoyeche ta likhte hobe.\n• Refund paben product er damer 30% kom, mane damer 70%.\n• Jemon: dam 1000 taka hole refund paben 700 taka.\n• Refund ongsho theke order number o somossa likhe abedon korun.',
    cod: '✅ Ha, Cash on Delivery ache. Age taka dite hobe na — product hate peye dekhe tarpor taka dilei hobe.',
    delivery: '🚚 Ha, saradesh e delivery deya hoy, 2-5 kormodibos lage. Dhakar vitore delivery charge 60 taka, Gazipur/Narayanganj e 100 taka, onno jelay 120 taka. 1500 taka ba tar beshi ordere delivery free. Order er somoy charge ta dekhano hobe.',
    payment: `💳 bKash o Nagad e payment kora jabe. Checkout e dekhano hobe kon number e koto taka pathate hobe — jar product, taka tar-i bKash e jabe, admin er percentage thakle alada dekhano hobe. Taka pathiye apnar number o TrxID din.\nDokaner bKash: ${cfg.bkashNumber || '-'} · Nagad: ${cfg.nagadNumber || '-'}`,
    offers: '🏷️ Coupon ba gift er kono system nai. Charer dam product er uporei dekhano ache, 1500 taka ba beshi ordere delivery free.',
    greeting: 'Assalamu alaikum! 👋 Market places e sagotom. Kon product khujchen, naki delivery/payment/refund niye jante chan? Likhen, ami sahajjo korchi.',
    fallback: `Dukkho, ei bishoye amar kache sothik tottho nei. Onuman kore bhul tottho dite chai na. 🙏
Product er naam likhe dam o bistarito jante paren, othoba delivery, Cash on Delivery, bKash/Nagad payment o refund niye jiggasa korte paren.${cfg.supportPhone || cfg.supportWhatsapp ? `
Sorashori kotha bolte helpline: ${cfg.supportPhone || '-'} · WhatsApp: ${cfg.supportWhatsapp || '-'}` : ''}`
  }  ,es: {
    refund: '↩️ Reembolso: necesita su número de pedido y el problema. Reembolso = precio menos 30% (recibe 70%; 1000৳ → 700৳). Solicítelo en la sección de reembolso.',
    cod: '✅ Sí, pago contra entrega disponible. Pague al recibir y revisar el paquete.',
    delivery: '🚚 Sí, entregamos en todo Bangladés en 2–5 días laborables. Dentro de Daca 60৳, Gazipur/Narayanganj 100৳, otros distritos 120৳; gratis desde 1500৳.',
    payment: `💳 Aceptamos bKash y Nagad. Al pagar verá a qué número enviar cuánto. Tienda bKash: ${cfg.bkashNumber || '-'} · Nagad: ${cfg.nagadNumber || '-'}`,
    offers: '🏷️ No hay sistema de cupones ni regalos. Los precios con descuento están en los productos y la entrega es gratis desde 1500৳.',
    greeting: '¡Hola! 👋 Bienvenido a Market places. ¿Qué producto busca, o pregunta sobre entrega, pago o reembolso?',
    fallback: `Lo siento, no lo sé / no puedo responder eso. No voy a adivinar. 🙏\nHelpline: ${cfg.supportPhone} · WhatsApp: ${cfg.supportWhatsapp}`
  },
  fr: {
    refund: '↩️ Remboursement : il faut le numéro de commande et le problème. Remboursement = prix moins 30% (vous recevez 70% ; 1000৳ → 700৳).',
    cod: '✅ Oui, paiement à la livraison disponible. Payez après réception et vérification.',
    delivery: '🚚 Oui, nous livrons dans tout le Bangladesh en 2–5 jours ouvrables. Dans Dacca 60৳, Gazipur/Narayanganj 100৳, autres districts 120৳ ; gratuite dès 1500৳.',
    payment: `💳 bKash et Nagad acceptés. Au paiement, vous verrez à quel numéro envoyer combien. Boutique bKash : ${cfg.bkashNumber || '-'} · Nagad : ${cfg.nagadNumber || '-'}`,
    offers: '🏷️ Il n\'y a ni coupons ni cadeaux. Les prix réduits sont sur les produits, livraison gratuite dès 1500৳.',
    greeting: 'Bonjour ! 👋 Bienvenue chez Market places. Quel produit cherchez-vous ?',
    fallback: `Désolé, je ne sais pas / je ne peux pas répondre à cela. Je ne vais pas deviner. 🙏\nHelpline : ${cfg.supportPhone} · WhatsApp : ${cfg.supportWhatsapp}`
  },
  de: {
    refund: '↩️ Rückerstattung: Bestellnummer und Problem nötig. Rückerstattung = Preis minus 30% (Sie erhalten 70%; 1000৳ → 700৳).',
    cod: '✅ Ja, Zahlung bei Lieferung verfügbar. Zahlen Sie nach Erhalt und Prüfung.',
    delivery: '🚚 Ja, wir liefern landesweit in Bangladesch in 2–5 Werktagen. Innerhalb von Dhaka 60৳, Gazipur/Narayanganj 100৳, andere Bezirke 120৳; kostenlos ab 1500৳.',
    payment: `💳 bKash und Nagad akzeptiert. An der Kasse sehen Sie, an welche Nummer wie viel zu senden ist. Shop bKash: ${cfg.bkashNumber || '-'} · Nagad: ${cfg.nagadNumber || '-'}`,
    offers: '🏷️ Es gibt keine Coupons oder Geschenke. Rabattpreise stehen bei den Produkten, kostenloser Versand ab 1500৳.',
    greeting: 'Hallo! 👋 Willkommen bei Market places. Welches Produkt suchen Sie?',
    fallback: `Entschuldigung, das weiß ich nicht / das kann ich nicht beantworten. Ich rate nicht. 🙏\nHelpline: ${cfg.supportPhone} · WhatsApp: ${cfg.supportWhatsapp}`
  },
  ru: {
    refund: '↩️ Возврат: нужен номер заказа и описание проблемы. Возврат = цена минус 30% (вы получаете 70%; 1000৳ → 700৳).',
    cod: '✅ Да, оплата при получении доступна. Платите после получения и проверки.',
    delivery: '🚚 Да, доставляем по всему Бангладеш за 2–5 рабочих дней. В Дакке 60৳, Газипур/Нараянгандж 100৳, другие районы 120৳; бесплатно от 1500৳.',
    payment: `💳 Принимаем bKash и Nagad. При оплате вы увидите, на какой номер и сколько отправить. Магазин bKash: ${cfg.bkashNumber || '-'} · Nagad: ${cfg.nagadNumber || '-'}`,
    offers: '🏷️ Купонов и подарков нет. Скидочные цены указаны у товаров, бесплатная доставка от 1500৳.',
    greeting: 'Здравствуйте! 👋 Добро пожаловать в Market places. Какой товар вы ищете?',
    fallback: `Извините, я не знаю / не могу на это ответить. Я не буду гадать. 🙏\nHelpline: ${cfg.supportPhone} · WhatsApp: ${cfg.supportWhatsapp}`
  },
  zh: {
    refund: '↩️ 退款：需要订单号和问题说明。退款 = 价格减30%（您收到70%；1000৳ → 700৳）。',
    cod: '✅ 是的，支持货到付款。收到并检查包裹后再付款。',
    delivery: '🚚 是的，孟加拉国全国配送，2–5个工作日。达卡市内60৳，加济布尔/纳拉扬甘杰100৳，其他地区120৳；1500৳及以上免运费。',
    payment: `💳 接受 bKash 和 Nagad。结账时会显示汇到哪个号码、汇多少。商店 bKash：${cfg.bkashNumber || '-'} · Nagad：${cfg.nagadNumber || '-'}`,
    offers: '🏷️ 没有优惠券或礼品系统。折扣价显示在商品上，1500৳及以上免运费。',
    greeting: '您好！👋 欢迎来到 Market places。您在找什么商品？',
    fallback: `抱歉，我不知道 / 无法回答。我不会猜测。🙏\nHelpline：${cfg.supportPhone} · WhatsApp：${cfg.supportWhatsapp}`
  },
  ja: {
    refund: '↩️ 返金：注文番号と問題の説明が必要です。返金＝価格−30%（70%を受け取ります。1000৳→700৳）。',
    cod: '✅ はい、代金引換が利用できます。受け取り・確認後に支払ってください。',
    delivery: '🚚 はい、バングラデシュ全国へ2〜5営業日で配送します。ダッカ市内60৳、ガジプール/ナラヤンガンジ100৳、他地区120৳。1500৳以上で送料無料。',
    payment: `💳 bKashとNagadが使えます。チェックアウトで送金先と金額が表示されます。店舗 bKash：${cfg.bkashNumber || '-'} · Nagad：${cfg.nagadNumber || '-'}`,
    offers: '🏷️ クーポンやギフトの仕組みはありません。割引価格は商品に表示され、1500৳以上で送料無料です。',
    greeting: 'こんにちは！👋 Market placesへようこそ。どの商品をお探しですか？',
    fallback: `すみません、それは分かりません／お答えできません。推測はしません。🙏\nHelpline：${cfg.supportPhone} · WhatsApp：${cfg.supportWhatsapp}`
  },
  ko: {
    refund: '↩️ 환불: 주문 번호와 문제 설명이 필요합니다. 환불 = 가격 − 30% (70%를 받습니다. 1000৳ → 700৳).',
    cod: '✅ 네, 착불(수령 후 결제)이 가능합니다. 받고 확인한 뒤 결제하세요.',
    delivery: '🚚 네, 방글라데시 전역에 2–5 영업일 내 배송합니다. 다카 시내 60৳, 가지푸르/나라양간지 100৳, 기타 지역 120৳. 1500৳ 이상 무료 배송.',
    payment: `💳 bKash와 Nagad를 받습니다. 결제 시 어느 번호로 얼마를 보낼지 표시됩니다. 상점 bKash: ${cfg.bkashNumber || '-'} · Nagad: ${cfg.nagadNumber || '-'}`,
    offers: '🏷️ 쿠폰이나 선물 시스템은 없습니다. 할인 가격은 상품에 표시되며 1500৳ 이상 무료 배송입니다.',
    greeting: '안녕하세요! 👋 Market places에 오신 것을 환영합니다. 어떤 상품을 찾으세요?',
    fallback: `죄송합니다. 그것은 모르겠습니다 / 답할 수 없습니다. 추측하지 않겠습니다. 🙏\nHelpline: ${cfg.supportPhone} · WhatsApp: ${cfg.supportWhatsapp}`
  }

});

export const honestFallback = (lang: string, cfg: { supportPhone: string; supportWhatsapp: string }): string => {
  const M: Record<string, string> = {
    bn: 'দুঃখিত, এই বিষয়ে আমার কাছে সঠিক তথ্য নেই। অনুমান করে ভুল তথ্য দিতে চাই না।',
    'bn-latn': 'Dukkho, ei bishoye amar kache sothik tottho nei. Onuman kore bhul tottho dite chai na.',
    en: "Sorry, I don't have accurate information about that, and I don't want to guess and mislead you.",
    ar: 'عذرًا، لا أعرف ذلك / لا أستطيع الإجابة. لن أخمن.',
    hi: 'माफ़ कीजिए, यह मैं नहीं जानता / नहीं कर सकता। मैं अनुमान नहीं लगाऊँगा।',
    ur: 'معذرت، یہ میں نہیں جانتا / نہیں کر سکتا۔ میں اندازہ نہیں لگاؤں گا۔',
    es: 'Lo siento, no lo sé / no puedo responder eso. No voy a adivinar.',
    fr: "Désolé, je ne sais pas / je ne peux pas répondre à cela. Je ne vais pas deviner.",
    de: 'Entschuldigung, das weiß ich nicht / das kann ich nicht beantworten. Ich rate nicht.',
    pt: 'Desculpe, não sei / não consigo responder isso. Não vou adivinhar.',
    it: 'Mi dispiace, non lo so / non posso rispondere. Non indovinerò.',
    tr: 'Üzgünüm, bunu bilmiyorum / cevaplayamam. Tahmin etmeyeceğim.',
    id: 'Maaf, saya tidak tahu / tidak bisa menjawab itu. Saya tidak akan menebak.',
    ms: 'Maaf, saya tidak tahu / tidak dapat menjawab itu. Saya tidak akan meneka.',
    vi: 'Xin lỗi, tôi không biết / không thể trả lời điều đó. Tôi sẽ không đoán.',
    pl: 'Przepraszam, nie wiem / nie mogę na to odpowiedzieć. Nie będę zgadywać.',
    sv: 'Förlåt, jag vet inte / jag kan inte svara på det. Jag gissar inte.',
    nl: 'Sorry, ik weet het niet / ik kan dat niet beantwoorden. Ik ga niet raden.',
    ru: 'Извините, я не знаю / не могу на это ответить. Я не буду гадать.',
    uk: 'Вибачте, я не знаю / не можу на це відповісти. Я не буду вгадувати.',
    zh: '抱歉，我不知道 / 无法回答。我不会猜测。',
    ja: 'すみません、それは分かりません／お答えできません。推測はしません。',
    ko: '죄송합니다. 그것은 모르겠습니다 / 답할 수 없습니다. 추측하지 않겠습니다.',
    ta: 'மன்னிக்கவும், அது எனக்குத் தெரியாது / பதிலளிக்க முடியாது. நான் யூகிக்க மாட்டேன்.',
    te: 'క్షమించండి, అది నాకు తెలియదు / సమాధానం చెప్పలేను. నేను ఊహించను.',
    th: 'ขออภัย ฉันไม่ทราบ / ตอบไม่ได้ ฉันจะไม่เดา',
    fa: 'متأسفم، نمی‌دانم / نمی‌توانم پاسخ دهم. حدس نمی‌زنم.',
    ps: 'بخښنه غواړم، زه نه پوهیږم / ځواب نشم ورکولی. اټکل به ونه کړم.'
  };
  const base = M[lang] || M.en;
  const contact = cfg.supportPhone || cfg.supportWhatsapp
    ? `\nHelpline: ${cfg.supportPhone || '-'} · WhatsApp: ${cfg.supportWhatsapp || '-'}`
    : '';
  return `${base} 🙏${contact}`;
};
