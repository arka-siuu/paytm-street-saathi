/** Vendor-screen strings in each vendor language, written in that language's own script. */

export type Lang = "hi" | "kn" | "ta" | "te" | "en";

export const LANGS: { code: Lang; short: string; name: string; locale: string }[] = [
  { code: "hi", short: "हि", name: "हिंदी", locale: "hi-IN" },
  { code: "kn", short: "ಕ", name: "ಕನ್ನಡ", locale: "kn-IN" },
  { code: "ta", short: "த", name: "தமிழ்", locale: "ta-IN" },
  { code: "te", short: "తె", name: "తెలుగు", locale: "te-IN" },
  { code: "en", short: "En", name: "English", locale: "en-IN" },
];

type Strings = {
  speak: string;
  tellToday: string;
  speakHint: string;
  listening: string;
  working: string;
  typeInstead: string;
  typePlaceholder: string;
  send: string;
  todaySales: string;
  cash: string;
  sales: string;
  bought: string;
  owe: string;
  short: string;
  covered: string;
  oneThing: string;
  listen: string;
  mismatch: (settled: string, said: string) => string;
  ok: string;
  confirmed: string;
  oneQuestion: string;
  beforeStart: string;
  agree: string;
  aiOffTitle: string;
  aiOffBody: string;
  save: string;
  navToday: string;
  navHistory: string;
  navDues: string;
  navSettings: string;
  askHistory: string;
  yesterday: string;
  last7: string;
  last14: string;
  noDues: string;
  pay: string;
  language: string;
  readAloud: string;
  myConsent: string;
  tryAgain: string;
  noMic: string;
  speakAgain: string;
  partnerOffer: string;
  kept: string;
  moneyWent: string;
  takenHome: string;
  cashMatched: (n: string) => string;
  cashUnexplained: (n: string) => string;
  countCash: string;
  cashInBox: string;
  notifications: string;
  noNotifications: string;
  youSaid: (date: string, quote: string) => string;
  stallsNearby: string;
  avgSales: string;
  bestHours: string;
  startCost: string;
  yourMargin: string;
  itemMargin: string;
  sampleData: string;
  notNow: string;
  willTry: string;
  dueNote: (who: string, amt: string) => string;
  missedNote: (days: number) => string;
  noCloseYet: string;
};

export const T: Record<Lang, Strings> = {
  hi: {
    speak: "बोलिए",
    tellToday: "आज का हिसाब बोलिए",
    speakHint: "कितना नकद आया, क्या ख़रीदा, किसे पैसे देने हैं",
    listening: "सुन रहे हैं… रोकने के लिए दबाएँ",
    working: "हिसाब बन रहा है…",
    typeInstead: "लिखकर बताएँ",
    typePlaceholder: "जैसे: आज 1800 नकद आया, 900 का तेल लिया",
    send: "भेजें",
    todaySales: "आज की बिक्री",
    cash: "नकद",
    sales: "बिक्री",
    bought: "ख़रीद",
    owe: "उधार बाकी",
    short: "कल के लिए कमी",
    covered: "कल के लिए पूरा",
    oneThing: "आज का एक काम",
    listen: "सुनें",
    mismatch: (s, c) => `Paytm से ${s} मिला, आपने ${c} बोला`,
    ok: "ठीक है",
    confirmed: "पक्का हो गया",
    oneQuestion: "एक सवाल",
    beforeStart: "शुरू करने से पहले",
    agree: "हाँ, शुरू करें",
    aiOffTitle: "आवाज़ वाला हिसाब बंद है",
    aiOffBody: "हर रक़म ख़ुद लिखनी होगी",
    save: "सेव करें",
    navToday: "आज",
    navHistory: "पिछला हिसाब",
    navDues: "उधार",
    navSettings: "सेटिंग",
    askHistory: "कौन सा दिन देखना है?",
    yesterday: "कल",
    last7: "पिछले 7 दिन",
    last14: "पिछले 14 दिन",
    noDues: "कोई उधार बाकी नहीं",
    pay: "भुगतान करें",
    language: "भाषा",
    readAloud: "बोलकर सुनाएँ",
    myConsent: "मेरी अनुमति",
    tryAgain: "दोबारा कोशिश करें",
    noMic: "माइक नहीं मिला, लिखकर बताएँ",
    speakAgain: "फिर से बोलें",
    partnerOffer: "पार्टनर ऑफ़र देखें · फ़ैसला पार्टनर का",
    kept: "बचा (मुनाफ़ा)",
    moneyWent: "पैसा कहाँ गया",
    takenHome: "घर",
    cashMatched: (n) => `गल्ले में ${n} · हिसाब मिला`,
    cashUnexplained: (n) => `${n} का हिसाब नहीं मिला`,
    countCash: "गल्ला गिनें",
    cashInBox: "गल्ले में कितने हैं?",
    notifications: "सूचनाएँ",
    noNotifications: "कोई नई सूचना नहीं",
    youSaid: (d, q) => `${d} को आपने कहा था “${q}”`,
    stallsNearby: "पास में बेचने वाले ठेले",
    avgSales: "औसत बिक्री / दिन",
    bestHours: "सबसे अच्छा समय",
    startCost: "शुरू करने का अंदाज़न ख़र्च",
    yourMargin: "आपका मुनाफ़ा (7 दिन)",
    itemMargin: "इसमें आम मुनाफ़ा",
    sampleData: "नमूना डेटा",
    notNow: "अभी नहीं",
    willTry: "कोशिश करूँगा",
    dueNote: (w, a) => `${w} के ${a} बाकी`,
    missedNote: (n) => `${n} दिन का हिसाब रह गया, अभी बताएँ?`,
    noCloseYet: "आज का हिसाब अभी बाकी है",
  },
  kn: {
    speak: "ಮಾತನಾಡಿ",
    tellToday: "ಇಂದಿನ ಲೆಕ್ಕ ಹೇಳಿ",
    speakHint: "ಎಷ್ಟು ನಗದು ಬಂತು, ಏನು ಖರೀದಿಸಿದಿರಿ, ಯಾರಿಗೆ ಕೊಡಬೇಕು",
    listening: "ಕೇಳುತ್ತಿದ್ದೇವೆ… ನಿಲ್ಲಿಸಲು ಒತ್ತಿ",
    working: "ಲೆಕ್ಕ ಮಾಡುತ್ತಿದ್ದೇವೆ…",
    typeInstead: "ಟೈಪ್ ಮಾಡಿ",
    typePlaceholder: "ಉದಾ: ಇಂದು 2000 ನಗದು, 700 ತರಕಾರಿ",
    send: "ಕಳುಹಿಸಿ",
    todaySales: "ಇಂದಿನ ಮಾರಾಟ",
    cash: "ನಗದು",
    sales: "ಮಾರಾಟ",
    bought: "ಖರೀದಿ",
    owe: "ಬಾಕಿ",
    short: "ನಾಳೆಗೆ ಕೊರತೆ",
    covered: "ನಾಳೆಗೆ ಸಾಕು",
    oneThing: "ಇಂದಿನ ಒಂದು ಕೆಲಸ",
    listen: "ಕೇಳಿ",
    mismatch: (s, c) => `Paytm ನಲ್ಲಿ ${s}, ನೀವು ${c} ಹೇಳಿದಿರಿ`,
    ok: "ಸರಿ",
    confirmed: "ಖಚಿತವಾಯಿತು",
    oneQuestion: "ಒಂದು ಪ್ರಶ್ನೆ",
    beforeStart: "ಶುರು ಮಾಡುವ ಮೊದಲು",
    agree: "ಹೌದು, ಶುರು ಮಾಡಿ",
    aiOffTitle: "ಧ್ವನಿ ಲೆಕ್ಕ ಬಂದ್ ಆಗಿದೆ",
    aiOffBody: "ಪ್ರತಿ ಮೊತ್ತವನ್ನು ನೀವೇ ಟೈಪ್ ಮಾಡಬೇಕು",
    save: "ಉಳಿಸಿ",
    navToday: "ಇಂದು",
    navHistory: "ಹಿಂದಿನ ಲೆಕ್ಕ",
    navDues: "ಬಾಕಿ",
    navSettings: "ಸೆಟ್ಟಿಂಗ್",
    askHistory: "ಯಾವ ದಿನ ನೋಡಬೇಕು?",
    yesterday: "ನಿನ್ನೆ",
    last7: "ಕಳೆದ 7 ದಿನ",
    last14: "ಕಳೆದ 14 ದಿನ",
    noDues: "ಯಾವುದೇ ಬಾಕಿ ಇಲ್ಲ",
    pay: "ಪಾವತಿಸಿ",
    language: "ಭಾಷೆ",
    readAloud: "ಓದಿ ಹೇಳಿ",
    myConsent: "ನನ್ನ ಒಪ್ಪಿಗೆ",
    tryAgain: "ಮತ್ತೆ ಪ್ರಯತ್ನಿಸಿ",
    noMic: "ಮೈಕ್ ಸಿಗಲಿಲ್ಲ, ಟೈಪ್ ಮಾಡಿ",
    speakAgain: "ಮತ್ತೆ ಹೇಳಿ",
    partnerOffer: "ಪಾರ್ಟ್ನರ್ ಆಫರ್ ನೋಡಿ · ನಿರ್ಧಾರ ಪಾರ್ಟ್ನರ್‌ದು",
    kept: "ಉಳಿದದ್ದು (ಲಾಭ)",
    moneyWent: "ಹಣ ಎಲ್ಲಿ ಹೋಯಿತು",
    takenHome: "ಮನೆಗೆ",
    cashMatched: (n) => `ಗಲ್ಲೆಯಲ್ಲಿ ${n} · ಲೆಕ್ಕ ಸರಿ`,
    cashUnexplained: (n) => `${n} ಲೆಕ್ಕ ಸಿಗಲಿಲ್ಲ`,
    countCash: "ಗಲ್ಲೆ ಎಣಿಸಿ",
    cashInBox: "ಗಲ್ಲೆಯಲ್ಲಿ ಎಷ್ಟಿದೆ?",
    notifications: "ಅಧಿಸೂಚನೆಗಳು",
    noNotifications: "ಹೊಸ ಅಧಿಸೂಚನೆ ಇಲ್ಲ",
    youSaid: (d, q) => `${d} ರಂದು “${q}” ಅಂದಿದ್ರಿ`,
    stallsNearby: "ಹತ್ತಿರ ಮಾರುವ ಅಂಗಡಿಗಳು",
    avgSales: "ಸರಾಸರಿ ಮಾರಾಟ / ದಿನ",
    bestHours: "ಉತ್ತಮ ಸಮಯ",
    startCost: "ಶುರು ಮಾಡಲು ಅಂದಾಜು ಖರ್ಚು",
    yourMargin: "ನಿಮ್ಮ ಲಾಭ (7 ದಿನ)",
    itemMargin: "ಇದರಲ್ಲಿ ಸಾಮಾನ್ಯ ಲಾಭ",
    sampleData: "ಮಾದರಿ ಡೇಟಾ",
    notNow: "ಈಗ ಬೇಡ",
    willTry: "ಪ್ರಯತ್ನಿಸುತ್ತೇನೆ",
    dueNote: (w, a) => `${w} ಗೆ ${a} ಬಾಕಿ`,
    missedNote: (n) => `${n} ದಿನದ ಲೆಕ್ಕ ಬಾಕಿ ಇದೆ, ಈಗ ಹೇಳುತ್ತೀರಾ?`,
    noCloseYet: "ಇಂದಿನ ಲೆಕ್ಕ ಇನ್ನೂ ಬಾಕಿ ಇದೆ",
  },
  ta: {
    speak: "பேசுங்கள்",
    tellToday: "இன்றைய கணக்கைச் சொல்லுங்கள்",
    speakHint: "எவ்வளவு ரொக்கம் வந்தது, என்ன வாங்கினீர்கள், யாருக்குக் கொடுக்க வேண்டும்",
    listening: "கேட்கிறோம்… நிறுத்த அழுத்தவும்",
    working: "கணக்கிடுகிறோம்…",
    typeInstead: "தட்டச்சு செய்யுங்கள்",
    typePlaceholder: "எ.கா: இன்று 1500 ரொக்கம், 600 காய்கறி",
    send: "அனுப்பு",
    todaySales: "இன்றைய விற்பனை",
    cash: "ரொக்கம்",
    sales: "விற்பனை",
    bought: "வாங்கியது",
    owe: "பாக்கி",
    short: "நாளைக்கு குறை",
    covered: "நாளைக்கு போதும்",
    oneThing: "இன்றைய ஒரு வேலை",
    listen: "கேளுங்கள்",
    mismatch: (s, c) => `Paytm-இல் ${s}, நீங்கள் ${c} என்றீர்கள்`,
    ok: "சரி",
    confirmed: "உறுதியானது",
    oneQuestion: "ஒரு கேள்வி",
    beforeStart: "தொடங்கும் முன்",
    agree: "சரி, தொடங்குங்கள்",
    aiOffTitle: "குரல் கணக்கு நிறுத்தப்பட்டுள்ளது",
    aiOffBody: "ஒவ்வொரு தொகையையும் நீங்களே தட்டச்சு செய்ய வேண்டும்",
    save: "சேமி",
    navToday: "இன்று",
    navHistory: "முந்தைய கணக்கு",
    navDues: "பாக்கி",
    navSettings: "அமைப்பு",
    askHistory: "எந்த நாளைப் பார்க்க வேண்டும்?",
    yesterday: "நேற்று",
    last7: "கடந்த 7 நாட்கள்",
    last14: "கடந்த 14 நாட்கள்",
    noDues: "பாக்கி எதுவும் இல்லை",
    pay: "செலுத்து",
    language: "மொழி",
    readAloud: "சத்தமாக வாசி",
    myConsent: "என் சம்மதம்",
    tryAgain: "மீண்டும் முயற்சிக்கவும்",
    noMic: "மைக் கிடைக்கவில்லை, தட்டச்சு செய்யுங்கள்",
    speakAgain: "மீண்டும் சொல்லுங்கள்",
    partnerOffer: "பார்ட்னர் ஆஃபர் · முடிவு பார்ட்னருடையது",
    kept: "மிச்சம் (லாபம்)",
    moneyWent: "பணம் எங்கே போனது",
    takenHome: "வீட்டுக்கு",
    cashMatched: (n) => `கல்லாவில் ${n} · கணக்கு சரி`,
    cashUnexplained: (n) => `${n} கணக்கு தெரியவில்லை`,
    countCash: "கல்லா எண்ணுங்கள்",
    cashInBox: "கல்லாவில் எவ்வளவு உள்ளது?",
    notifications: "அறிவிப்புகள்",
    noNotifications: "புதிய அறிவிப்பு இல்லை",
    youSaid: (d, q) => `${d} அன்று “${q}” என்றீர்கள்`,
    stallsNearby: "அருகில் விற்கும் கடைகள்",
    avgSales: "சராசரி விற்பனை / நாள்",
    bestHours: "சிறந்த நேரம்",
    startCost: "தொடங்க தோராய செலவு",
    yourMargin: "உங்கள் லாபம் (7 நாள்)",
    itemMargin: "இதில் வழக்கமான லாபம்",
    sampleData: "மாதிரி தரவு",
    notNow: "இப்போது வேண்டாம்",
    willTry: "முயற்சிக்கிறேன்",
    dueNote: (w, a) => `${w} க்கு ${a} பாக்கி`,
    missedNote: (n) => `${n} நாள் கணக்கு விடுபட்டது, இப்போது சொல்கிறீர்களா?`,
    noCloseYet: "இன்றைய கணக்கு இன்னும் சொல்லவில்லை",
  },
  te: {
    speak: "మాట్లాడండి",
    tellToday: "ఈ రోజు లెక్క చెప్పండి",
    speakHint: "ఎంత నగదు వచ్చింది, ఏం కొన్నారు, ఎవరికి ఇవ్వాలి",
    listening: "వింటున్నాం… ఆపడానికి నొక్కండి",
    working: "లెక్క చేస్తున్నాం…",
    typeInstead: "టైప్ చేయండి",
    typePlaceholder: "ఉదా: ఈ రోజు 1600 నగదు, 500 సరుకు",
    send: "పంపండి",
    todaySales: "ఈ రోజు అమ్మకాలు",
    cash: "నగదు",
    sales: "అమ్మకాలు",
    bought: "కొనుగోలు",
    owe: "బాకీ",
    short: "రేపటికి లోటు",
    covered: "రేపటికి సరిపోతుంది",
    oneThing: "ఈ రోజు ఒక పని",
    listen: "వినండి",
    mismatch: (s, c) => `Paytm లో ${s}, మీరు ${c} అన్నారు`,
    ok: "సరే",
    confirmed: "నిర్ధారించబడింది",
    oneQuestion: "ఒక ప్రశ్న",
    beforeStart: "ప్రారంభించే ముందు",
    agree: "అవును, ప్రారంభించండి",
    aiOffTitle: "వాయిస్ లెక్క ఆపివేయబడింది",
    aiOffBody: "ప్రతి మొత్తాన్ని మీరే టైప్ చేయాలి",
    save: "సేవ్ చేయండి",
    navToday: "ఈ రోజు",
    navHistory: "గత లెక్క",
    navDues: "బాకీ",
    navSettings: "సెట్టింగ్",
    askHistory: "ఏ రోజు చూడాలి?",
    yesterday: "నిన్న",
    last7: "గత 7 రోజులు",
    last14: "గత 14 రోజులు",
    noDues: "బాకీ ఏదీ లేదు",
    pay: "చెల్లించండి",
    language: "భాష",
    readAloud: "చదివి వినిపించు",
    myConsent: "నా అనుమతి",
    tryAgain: "మళ్ళీ ప్రయత్నించండి",
    noMic: "మైక్ దొరకలేదు, టైప్ చేయండి",
    speakAgain: "మళ్ళీ చెప్పండి",
    partnerOffer: "పార్ట్‌నర్ ఆఫర్ · నిర్ణయం పార్ట్‌నర్‌దే",
    kept: "మిగిలింది (లాభం)",
    moneyWent: "డబ్బు ఎక్కడికి వెళ్ళింది",
    takenHome: "ఇంటికి",
    cashMatched: (n) => `గల్లాలో ${n} · లెక్క సరిపోయింది`,
    cashUnexplained: (n) => `${n} లెక్క తెలియలేదు`,
    countCash: "గల్లా లెక్కించండి",
    cashInBox: "గల్లాలో ఎంత ఉంది?",
    notifications: "నోటిఫికేషన్లు",
    noNotifications: "కొత్త నోటిఫికేషన్ లేదు",
    youSaid: (d, q) => `${d}న మీరు “${q}” అన్నారు`,
    stallsNearby: "దగ్గరలో అమ్మే బండ్లు",
    avgSales: "సగటు అమ్మకం / రోజు",
    bestHours: "మంచి సమయం",
    startCost: "మొదలుపెట్టడానికి అంచనా ఖర్చు",
    yourMargin: "మీ లాభం (7 రోజులు)",
    itemMargin: "దీనిలో సాధారణ లాభం",
    sampleData: "నమూనా డేటా",
    notNow: "ఇప్పుడు కాదు",
    willTry: "ప్రయత్నిస్తాను",
    dueNote: (w, a) => `${w} కి ${a} బాకీ`,
    missedNote: (n) => `${n} రోజుల లెక్క మిగిలింది, ఇప్పుడు చెబుతారా?`,
    noCloseYet: "ఈ రోజు లెక్క ఇంకా చెప్పలేదు",
  },
  en: {
    speak: "Speak",
    tellToday: "Tell me about today",
    speakHint: "Cash in, what you bought, who you owe",
    listening: "Listening… tap to stop",
    working: "Working it out…",
    typeInstead: "Type instead",
    typePlaceholder: "e.g. 1800 cash today, 900 on oil",
    send: "Send",
    todaySales: "Today's sales",
    cash: "Cash",
    sales: "Sales",
    bought: "Bought",
    owe: "You owe",
    short: "Short for tomorrow",
    covered: "Covered for tomorrow",
    oneThing: "One thing to do",
    listen: "Listen",
    mismatch: (s, c) => `Paytm got ${s}, you said ${c}`,
    ok: "OK",
    confirmed: "Confirmed",
    oneQuestion: "One question",
    beforeStart: "Before we start",
    agree: "Yes, start",
    aiOffTitle: "Voice accounts are off",
    aiOffBody: "Type every amount yourself",
    save: "Save",
    navToday: "Today",
    navHistory: "History",
    navDues: "Dues",
    navSettings: "Settings",
    askHistory: "Which days?",
    yesterday: "Yesterday",
    last7: "Last 7 days",
    last14: "Last 14 days",
    noDues: "Nothing owed",
    pay: "Pay",
    language: "Language",
    readAloud: "Read aloud",
    myConsent: "My consent",
    tryAgain: "Please try again",
    noMic: "No microphone, please type",
    speakAgain: "Speak again",
    partnerOffer: "Partner offer · partner decides",
    kept: "Kept (profit)",
    moneyWent: "Where the money went",
    takenHome: "Home",
    cashMatched: (n) => `${n} in the box · matches`,
    cashUnexplained: (n) => `${n} not accounted for`,
    countCash: "Count cash",
    cashInBox: "How much is in the box?",
    notifications: "Notifications",
    noNotifications: "Nothing new",
    youSaid: (d, q) => `On ${d} you said “${q}”`,
    stallsNearby: "Stalls selling it nearby",
    avgSales: "Avg sales / day",
    bestHours: "Best hours",
    startCost: "Estimated start cost",
    yourMargin: "Your margin (7 days)",
    itemMargin: "Typical margin for it",
    sampleData: "sample data",
    notNow: "Not now",
    willTry: "I'll try it",
    dueNote: (w, a) => `${a} due to ${w}`,
    missedNote: (n) => `${n} days not recorded, tell me now?`,
    noCloseYet: "Today's close is still to do",
  },
};

export function langOf(code?: string): Lang {
  return (["hi", "kn", "ta", "te", "en"].includes(code || "") ? code : "hi") as Lang;
}

export function localeOf(code: Lang): string {
  return LANGS.find((l) => l.code === code)?.locale || "en-IN";
}
