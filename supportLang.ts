// Support AI language detection + localised core answers.
// Reply in the language the customer writes in (per message).

// Reply in the language the customer writes in (per message).
export const detectReplyLang = (text: string): string => {
  if (/[\u0980-\u09FF]/.test(text)) return 'bn';
  if (/[\u0900-\u097F]/.test(text)) return 'hi';
  if (/[\u0600-\u06FF]/.test(text)) return /[ےھٹڈڑچپگ]/.test(text) ? 'ur' : 'ar';
  const low = ` ${text.toLowerCase()} `;
  if (/\b(kivabe|koto|dam|chai|hobe|ache|kobe|keno|taka|bolen|janaben|pathaben|lagbe|korsi|pabo|diben|niben|asbe|jabe|valo|bhalo)\b/.test(low)) return 'bn-latn';
  if (/\b(hola|gracias|precio|envio|envío|quiero|cuanto|cuánto)\b/.test(low)) return 'es';
  if (/\b(bonjour|merci|prix|livraison|combien)\b/.test(low)) return 'fr';
  if (/\b(hallo|danke|preis|lieferung|wie viel)\b/.test(low)) return 'de';
  return 'en';
};
export const langNameFor = (replyLang: string): string => ({ bn: 'Bengali', 'bn-latn': 'Roman Bengali (Banglish, Latin script)', en: 'English', ar: 'Arabic', hi: 'Hindi', ur: 'Urdu', es: 'Spanish', fr: 'French', de: 'German' } as Record<string, string>)[replyLang] || 'English';
// Localised core answers: Arabic, Hindi, Urdu, Roman Bangla.
export const localizedTemplates = (cfg: { bkashNumber?: string; nagadNumber?: string; supportPhone: string; supportWhatsapp: string }): Record<string, Record<string, string>> => ({
  ar: {
    refund: '↩️ سياسة الاسترداد:\n• تحتاج رقم الطلب ووصف المشكلة.\n• الاسترداد = سعر المنتج ناقص 30% (تستلم 70%).\n• مثال: منتج بسعر 1000৳ يُسترد منه 700৳.\n• قدّم الطلب من قسم الاسترداد برقم الطلب والمشكلة.',
    cod: '✅ نعم، الدفع عند الاستلام متاح. ادفع بعد استلام الطرد وفحصه.',
    delivery: '🚚 التوصيل: داخل دكا عادة 24–48 ساعة، وفي كل البلاد 2–4 أيام عمل. رسوم التوصيل تظهر عند الطلب؛ مجاني للطلبات 1500৳ أو أكثر.',
    payment: `💳 نقبل bKash وNagad. عند الدفع سترى بالضبط إلى أي رقم وكم ترسل — تذهب الأموال إلى bKash صاحب المنتج، وتظهر نسبة الإدارة بشكل منفصل. ثم أدخل رقمك وTrxID.\nمتجر bKash: ${cfg.bkashNumber || '-'} · Nagad: ${cfg.nagadNumber || '-'}`,
    offers: '🏷️ العروض الحالية تظهر على الصفحة الرئيسية وعلى المنتجات. التوصيل مجاني للطلبات 1500৳ أو أكثر. أخبرني ما الذي تبحث عنه وسأجد لك أفضل سعر.',
    greeting: 'مرحبًا! 👋 أهلًا بك في Market places. أخبرني ما المنتج الذي تبحث عنه، أو اسأل عن التوصيل أو الدفع أو الاسترداد.',
    fallback: `عذرًا، لم أفهم ذلك تمامًا. 🙏\nيمكنك السؤال عن منتج بالاسم، أو عن التوصيل والدفع عند الاستلام وbKash/Nagad والاسترداد.\nللتحدث مع إنسان: ${cfg.supportPhone} · WhatsApp: ${cfg.supportWhatsapp}`
  },
  hi: {
    refund: '↩️ रिफंड नियम:\n• ऑर्डर नंबर और समस्या का विवरण चाहिए।\n• रिफंड = प्रोडक्ट की कीमत − 30% (आपको 70% मिलेगा)।\n• उदाहरण: 1000৳ के प्रोडक्ट पर 700৳ रिफंड।\n• रिफंड सेक्शन में ऑर्डर नंबर और समस्या लिखकर आवेदन करें।',
    cod: '✅ हाँ, कैश ऑन डिलीवरी उपलब्ध है। पार्सल मिलने और जाँचने के बाद भुगतान करें।',
    delivery: '🚚 डिलीवरी: ढाका के अंदर आमतौर पर 24–48 घंटे, पूरे देश में 2–4 कार्यदिवस। डिलीवरी चार्ज चेकआउट पर दिखेगा; 1500৳ या अधिक के ऑर्डर पर मुफ़्त।',
    payment: `💳 bKash और Nagad स्वीकार हैं। चेकआउट पर दिखेगा किस नंबर पर कितना भेजना है — पैसा प्रोडक्ट मालिक के अपने bKash में जाएगा, एडमिन प्रतिशत अलग दिखेगा। फिर अपना नंबर और TrxID दें।\nदुकान bKash: ${cfg.bkashNumber || '-'} · Nagad: ${cfg.nagadNumber || '-'}`,
    offers: '🏷️ मौजूदा ऑफ़र होमपेज और प्रोडक्ट पर दिखते हैं। 1500৳ या अधिक के ऑर्डर पर डिलीवरी मुफ़्त है। बताइए क्या चाहिए, मैं सबसे अच्छा दाम खोज दूँगा।',
    greeting: 'नमस्ते! 👋 Market places में स्वागत है। बताइए कौन सा प्रोडक्ट चाहिए, या डिलीवरी, पेमेंट या रिफंड के बारे में पूछें।',
    fallback: `माफ़ कीजिए, मैं ठीक से समझ नहीं पाया। 🙏\nप्रोडक्ट का नाम लिखकर पूछें, या डिलीवरी, कैश ऑन डिलीवरी, bKash/Nagad पेमेंट और रिफंड के बारे में पूछें।\nइंसान से बात के लिए: ${cfg.supportPhone} · WhatsApp: ${cfg.supportWhatsapp}`
  },
  ur: {
    refund: '↩️ رقم واپسی کا اصول:\n• آرڈر نمبر اور مسئلے کی تفصیل چاہیے۔\n• رقم واپسی = پروڈکٹ کی قیمت − 30% (آپ کو 70% ملے گا)۔\n• مثال: 1000৳ کے پروڈکٹ پر 700৳ واپس۔\n• رقم واپسی کے حصے میں آرڈر نمبر اور مسئلہ لکھ کر درخواست دیں۔',
    cod: '✅ جی ہاں، کیش آن ڈیلیوری دستیاب ہے۔ پارسل ملنے اور چیک کرنے کے بعد ادائیگی کریں۔',
    delivery: '🚚 ڈیلیوری: ڈھاکہ کے اندر عموماً 24–48 گھنٹے، پورے ملک میں 2–4 کاروباری دن۔ ڈیلیوری چارج چیک آؤٹ پر نظر آئے گا؛ 1500৳ یا زیادہ کے آرڈر پر مفت۔',
    payment: `💳 bKash اور Nagad قبول ہیں۔ چیک آؤٹ پر نظر آئے گا کس نمبر پر کتنا بھیجنا ہے — رقم پروڈکٹ مالک کے اپنے bKash میں جائے گی، ایڈمن فیصد الگ نظر آئے گا۔ پھر اپنا نمبر اور TrxID دیں۔\nدکان bKash: ${cfg.bkashNumber || '-'} · Nagad: ${cfg.nagadNumber || '-'}`,
    offers: '🏷️ موجودہ آفرز ہوم پیج اور پروڈکٹس پر نظر آتی ہیں۔ 1500৳ یا زیادہ کے آرڈر پر ڈیلیوری مفت ہے۔ بتائیں کیا چاہیے، میں بہترین قیمت تلاش کروں گا۔',
    greeting: 'السلام علیکم! 👋 Market places میں خوش آمدید۔ بتائیں کون سا پروڈکٹ چاہیے، یا ڈیلیوری، ادائیگی یا رقم واپسی کے بارے میں پوچھیں۔',
    fallback: `معذرت، میں ٹھیک سے سمجھ نہیں پایا۔ 🙏\nپروڈکٹ کا نام لکھ کر پوچھیں، یا ڈیلیوری، کیش آن ڈیلیوری، bKash/Nagad ادائیگی اور رقم واپسی کے بارے میں پوچھیں۔\nانسان سے بات کے لیے: ${cfg.supportPhone} · WhatsApp: ${cfg.supportWhatsapp}`
  },
  'bn-latn': {
    refund: '↩️ Refund er niyom:\n• Order number ar ki somossa hoyeche ta likhte hobe.\n• Refund paben product er damer 30% kom, mane damer 70%.\n• Jemon: dam 1000 taka hole refund paben 700 taka.\n• Refund ongsho theke order number o somossa likhe abedon korun.',
    cod: '✅ Ha, Cash on Delivery ache. Product hate peye dekhe tarpor taka dilei hobe.',
    delivery: '🚚 Delivery: Dhakar vitore sadharonoto 24-48 ghonta, saradeshe 2-4 kormodibos. Delivery charge order er somoy dekhano hoy, 1500 taka ba tar beshi ordere delivery free.',
    payment: `💳 bKash o Nagad e payment kora jabe. Checkout e dekhano hobe kon number e koto taka pathate hobe — jar product, taka tar-i bKash e jabe, admin er percentage thakle alada dekhano hobe. Taka pathiye apnar number o TrxID din.\nDokaner bKash: ${cfg.bkashNumber || '-'} · Nagad: ${cfg.nagadNumber || '-'}`,
    offers: '🏷️ Offer gulo homepage o product er upore dekhano ache. 1500 taka ba tar beshi ordere delivery free. Ki lagbe bolen, ami valo dam khuje dicchi.',
    greeting: 'Assalamu alaikum! 👋 Market places e sagotom. Kon product khujchen, naki delivery/payment/refund niye jante chan? Likhen, ami sahajjo korchi.',
    fallback: `Dukkho, eta ami thik bujhte parini. 🙏\nProduct er naam likhe dam o bistarito jante paren, othoba delivery, cash on delivery, bKash/Nagad payment o refund niye jiggasa korte paren.\nSorashori kotha bolte helpline: ${cfg.supportPhone} · WhatsApp: ${cfg.supportWhatsapp}`
  }
});
