/**
 * Word lists used by the clinical understanding engine.
 * Everything here is plain data so new words can be added without touching the logic.
 */

/**
 * Hindi speech recognition returns Devanagari (often including English words such as
 * "ब्लड प्रेशर"). These are mapped to Roman script so one set of rules handles
 * English, Hinglish and Hindi. Words not listed are left untouched.
 */
export const DEVANAGARI: Record<string, string> = {
  // vitals
  'ब्लड प्रेशर': 'blood pressure', 'बीपी': 'bp', 'बी पी': 'bp', 'रक्तचाप': 'blood pressure',
  'पल्स': 'pulse', 'नब्ज': 'pulse', 'हार्ट रेट': 'heart rate', 'धड़कन तेज': 'palpitations',
  'टेंपरेचर': 'temperature', 'टेम्परेचर': 'temperature', 'तापमान': 'temperature',
  'ऑक्सीजन': 'oxygen', 'सैचुरेशन': 'saturation', 'वजन': 'weight', 'लंबाई': 'height',
  'ब्लड शुगर': 'blood sugar', 'शुगर': 'sugar', 'हीमोग्लोबिन': 'hemoglobin',
  'कोलेस्ट्रॉल': 'cholesterol', 'प्लेटलेट': 'platelet', 'विटामिन डी': 'vitamin d',
  'रेस्पिरेटरी रेट': 'respiratory rate', 'डिग्री': 'degrees', 'फारेनहाइट': 'fahrenheit',
  'सेल्सियस': 'celsius', 'प्रतिशत': '%', 'परसेंट': '%', 'किलो': 'kg', 'एमजी': 'mg',
  'बाय': 'by', 'बाई': 'by', 'ओवर': 'over', 'बटा': 'bata', 'पॉइंट': 'point',
  // symptoms
  'बुखार': 'bukhar', 'फीवर': 'fever', 'सूखी खांसी': 'sukhi khansi', 'खांसी': 'khansi',
  'कफ': 'cough', 'सिर दर्द': 'sir dard', 'सिरदर्द': 'sir dard', 'सर दर्द': 'sir dard',
  'सिर में दर्द': 'sir mein dard', 'पेट दर्द': 'pet dard', 'पेट में दर्द': 'pet mein dard',
  'सीने में दर्द': 'seene mein dard', 'छाती में दर्द': 'chhati mein dard',
  'कमर दर्द': 'kamar dard', 'कमर में दर्द': 'kamar mein dard', 'बदन दर्द': 'badan dard',
  'गले में दर्द': 'gale mein dard', 'गले में खराश': 'gale mein kharash',
  'जोड़ों में दर्द': 'jodon mein dard', 'घुटने में दर्द': 'ghutne mein dard',
  'सांस फूलना': 'saans phoolna', 'सांस फूल': 'saans phool', 'सांस लेने में': 'saans lene mein',
  'दिक्कत': 'dikkat', 'तकलीफ': 'takleef', 'परेशानी': 'pareshani', 'दर्द': 'dard',
  'उल्टी': 'ulti', 'जी मिचला': 'ji michla', 'दस्त': 'dast', 'लूज मोशन': 'loose motion',
  'कब्ज': 'kabz', 'चक्कर': 'chakkar', 'कमजोरी': 'kamzori', 'थकान': 'thakan',
  'जुकाम': 'zukam', 'सर्दी': 'sardi', 'खुजली': 'khujli', 'सूजन': 'sujan',
  'पसीना': 'paseena', 'ठंड लग': 'thand lag', 'भूख नहीं': 'bhookh nahi',
  'नींद नहीं': 'neend nahi',
  // history, allergy, medicines
  'एलर्जी': 'allergy', 'पेनिसिलिन': 'penicillin', 'सल्फा': 'sulfa', 'धूल': 'dust',
  'पैरासिटामोल': 'paracetamol', 'मेटफॉर्मिन': 'metformin', 'एस्पिरिन': 'aspirin',
  'एमोक्सिसिलिन': 'amoxicillin', 'आइबुप्रोफेन': 'ibuprofen', 'दवाई': 'dawai', 'दवा': 'dawai',
  'टैबलेट': 'tablet', 'डायबिटीज': 'diabetes', 'अस्थमा': 'asthma', 'थायराइड': 'thyroid',
  'हाइपरटेंशन': 'hypertension', 'ऑपरेशन': 'operation', 'सर्जरी': 'surgery',
  'वायरल': 'viral', 'इन्फेक्शन': 'infection', 'मम्मी': 'mummy', 'पापा': 'papa',
  'मां': 'mother', 'पिता': 'father', 'भाई': 'brother', 'बहन': 'sister',
  // severity and time
  'हल्का': 'halka', 'हल्की': 'halki', 'तेज': 'tez', 'बहुत': 'bahut', 'ज्यादा': 'zyada',
  'दिनों': 'din', 'दिन': 'din', 'हफ्ते': 'hafte', 'हफ्ता': 'hafte', 'महीने': 'mahine',
  'महीना': 'mahine', 'घंटे': 'ghante', 'साल': 'saal', 'पिछले': 'pichle', 'कल': 'kal',
  'सुबह': 'subah', 'शाम': 'shaam', 'रात': 'raat', 'बार': 'baar', 'बाद': 'baad',
  // numbers
  'एक': 'ek', 'दो': 'do', 'तीन': 'teen', 'चार': 'char', 'पांच': 'paanch', 'छह': 'chhe',
  'छः': 'chhe', 'सात': 'saat', 'आठ': 'aath', 'नौ': 'nau', 'दस': 'das', 'पंद्रह': 'pandrah',
  'बीस': 'bees', 'तीस': 'tees', 'चालीस': 'chalis', 'पचास': 'pachas', 'साठ': '60',
  'सत्तर': 'sattar', 'अस्सी': 'assi', 'नब्बे': 'nabbe', 'सौ': 'sau', 'डेढ़': 'dedh',
  'ढाई': 'dhai',
  // grammar
  'नहीं': 'nahi', 'नही': 'nahi', 'लेकिन': 'lekin', 'मगर': 'magar', 'और': 'aur', 'या': 'ya',
  'हैं': 'hain', 'है': 'hai', 'हूं': 'hoon', 'हुई': 'hui', 'हुआ': 'hua', 'था': 'tha', 'थी': 'thi',
  'से': 'se', 'को': 'ko', 'का': 'ka', 'की': 'ki', 'के': 'ke', 'में': 'mein', 'मैं': 'main',
  'मुझे': 'mujhe', 'मरीज': 'patient', 'पेशेंट': 'patient', 'भी': 'bhi', 'कोई': 'koi',
  'किसी': 'kisi', 'क्या': 'kya', 'आपको': 'aapko', 'हां': 'haan', 'जी': 'ji', 'कब': 'kab',
  'ले रहा': 'le raha', 'ले रही': 'le rahi', 'ले रहे': 'le rahe', 'ले': 'le',
  'रहा': 'raha', 'रही': 'rahi', 'रहे': 'rahe', 'लगता': 'lagta', 'लीजिए': 'lijiye', 'लेना': 'lena',
  'हो': 'ho', 'गया': 'gaya', 'गई': 'gayi', 'रोज': 'roz', 'अभी': 'abhi', 'आज': 'aaj'
};

const ache = (part: string) =>
  String.raw`(?:${part})\s+(?:mein\s+|me\s+)?(?:bahut\s+|tez\s+|halka\s+|thoda\s+)?dard`;

/** [label written into the chart, pattern]. Put more specific entries first. */
export const SYMPTOMS: [string, string][] = [
  ['Chest pain', String.raw`chest (?:pain|tightness|discomfort)|pain in (?:the |my |his |her )?chest|${ache('seene|seena|chhati|chest')}`],
  ['Shortness of breath', String.raw`short(?:ness)? of breath|breathless(?:ness)?|dyspn(?:o)?ea|(?:difficulty|trouble|problem) (?:in |with )?breathing|saans (?:phool\w*|lene (?:mein |me )?(?:dikkat|takleef|pareshani|problem))`],
  ['Dry cough', String.raw`dry cough|sukh[ai] khans?i|sookhi khans?i`],
  ['Productive cough', String.raw`productive cough|wet cough|cough with (?:phlegm|sputum)|balgam`],
  ['Cough', String.raw`cough(?:ing|s)?|khansi|khaansi|khasi`],
  ['Headache', String.raw`head ?aches?|migraine|${ache('sir|sar|head')}`],
  ['Sore throat', String.raw`sore throat|throat pain|pain in (?:the |my |his |her )?throat|gale (?:mein |me )?kharash|${ache('gale|gala|throat')}`],
  ['Abdominal pain', String.raw`abdominal pain|stomach ?(?:pain|ache)|tummy (?:pain|ache)|pain in (?:the |my |his |her )?(?:abdomen|stomach|belly)|${ache('pet|stomach')}`],
  ['Back pain', String.raw`back ?(?:pain|ache)|pain in (?:the |my |his |her )?(?:lower )?back|${ache('kamar|peeth|back')}`],
  ['Knee pain', String.raw`knee pain|pain in (?:the |my |his |her )?(?:right |left )?knees?|${ache('ghutne|ghutno|knee')}`],
  ['Joint pain', String.raw`joint pains?|${ache('jodo|jodon|joints?')}`],
  ['Ear pain', String.raw`ear ?(?:pain|ache)|${ache('kaan|ear')}`],
  ['Body ache', String.raw`body ?(?:pain|aches?)|myalgia|${ache('badan|body|shareer')}`],
  ['Loss of appetite', String.raw`loss of appetite|poor appetite|(?:bhookh|bhook) (?:nahi|kam)(?: lag\w*)?`],
  ['Weight loss', String.raw`weight loss|los(?:ing|t) weight|wazan kam`],
  ['Insomnia', String.raw`insomnia|poor sleep|trouble sleeping|(?:can't|cannot) sleep|neend nahi(?: aa?t?i?)?`],
  ['Blurred vision', String.raw`blurr?(?:ed|y) vision|dhundhla`],
  ['Burning urination', String.raw`burning (?:urination|micturition|urine)|peshab (?:mein |me )?jalan`],
  ['Acidity', String.raw`acidity|heart ?burn|acid reflux`],
  ['Runny nose', String.raw`runny nose|naak beh\w*`],
  ['Common cold', String.raw`(?:common )?cold(?! water| drinks?| compress| weather| sweats?| food)|zukh?am|jukam|sardi`],
  ['Fever', String.raw`fever(?:ish)?|bukh?aa?r`],
  ['Chills', String.raw`chills|shivering|rigou?rs|thand lag\w*|kapkapi`],
  ['Vomiting', String.raw`vomit(?:ing|s|ed)?|throwing up|ulti(?:yan)?`],
  ['Nausea', String.raw`nause(?:a|ous)|ji mi?a?chla\w*`],
  ['Diarrhoea', String.raw`diarrh?o?ea|loose (?:motions?|stools?)|dast`],
  ['Constipation', String.raw`constipat(?:ion|ed)|kabz|kabj`],
  ['Dizziness', String.raw`dizz(?:y|iness)|giddiness|light ?headed(?:ness)?|chakkar`],
  ['Fatigue', String.raw`fatigued?|tired(?:ness)?|thakan|thakaan|thakawat`],
  ['Weakness', String.raw`weakness|kamzori|kamjori`],
  ['Palpitations', String.raw`palpitations?|dhadkan (?:tez|badh\w*)`],
  ['Swelling', String.raw`swelling|swollen|o?edema|sujan|soojan`],
  ['Rash', String.raw`rash(?:es)?|daane`],
  ['Itching', String.raw`itch(?:ing|y|iness)|khujli|khujali`],
  ['Sweating', String.raw`sweat(?:ing|s)|paseena|pasina`],
  ['Numbness', String.raw`numb(?:ness)?|tingling|jhunjhuni`],
  ['Fainting', String.raw`fainting|fainted|syncope|behosh\w*`]
];

/** Long-term conditions, used for past illness and family history. */
export const CONDITIONS: [string, string][] = [
  ['Diabetes', String.raw`diabet(?:es|ic)|madhumeh|sugar (?:ki|ka) (?:bimari|beemari|patient|problem)|sugar patient`],
  ['Hypertension', String.raw`hypertensi(?:on|ve)|high (?:bp|blood pressure)(?! \d| (?:is|of|reading))|bp (?:ki|ka) (?:bimari|beemari|patient|problem)`],
  ['Asthma', String.raw`asthma(?:tic)?|dama`],
  ['Hypothyroidism', String.raw`hypothyroid(?:ism)?|thyroid (?:problem|disorder|ki bimari|patient)`],
  ['Heart disease', String.raw`heart (?:disease|attack|failure|problem)|coronary artery disease`],
  ['Stroke', String.raw`stroke`],
  ['Tuberculosis', String.raw`tuberculosis`],
  ['Cancer', String.raw`cancer`],
  ['Kidney disease', String.raw`kidney (?:disease|failure|stones?)`],
  ['High cholesterol', String.raw`high cholesterol|dyslipid(?:a)?emia`],
  ['Epilepsy', String.raw`epilep(?:sy|tic)|seizure disorder`],
  ['Arthritis', String.raw`(?:osteo)?arthritis`]
];

export const FAMILY = String.raw`mother|father|brother|sister|parents?|grand(?:mother|father|parents?)|family history|runs in (?:the |his |her )?family|uncle|aunt|mummy|mummi|papa|pitaji|maa|bhai|behen|dada|dadi|nana|nani`;
