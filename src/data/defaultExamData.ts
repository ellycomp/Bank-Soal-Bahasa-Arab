import { ExamData } from '../types/exam';

export const DEFAULT_EXAM_DATA: ExamData = {
  kop: {
    yayasanName: 'YAYASAN SIT QUDWAH SUNGAI RENGIT',
    schoolName: 'SD IT QUDWAH SUNGAI RENGIT',
    npsn: '70044738',
    akreditasi: '-',
    addressLine1: 'Jl. Qudwah RT 04/02 Talang Mainan Sungai Rengit',
    addressLine2: 'Talang Kelapa, Banyuasin, Sumatera Selatan',
    postalCode: '30961',
    email: 'sitqudwah@gmail.com',
    whatsapp: '0811 714717',
    website: 'https://www.sitqudwahsungairengit.sch.id',
    leftLogoUrl: './assets/logo-yayasan.png',
    rightLogoUrl: './assets/logo-sit.png',
  },
  identity: {
    examTitle: 'Sumatif Akhir Semester',
    academicYear: '2026/2027',
    semester: 'Ganjil',
    subject: 'Bahasa Arab',
    className: '3 Ibnu Umar',
    dayDate: 'Kamis, 3 Desember 2026',
    duration: '60 menit',
  },
  generalInstructions: [
    'Bacalah soal dengan seksama!',
    'Tanyakan pada guru pengawas jika ada soal yang kurang dimengerti!',
    'Lingkari (O) atau silanglah (X) jawaban yang menurutmu benar!',
    'Isilah jawaban uraian dengan benar!',
  ],
  sections: {
    pilihan_ganda: {
      label: 'A.',
      title: 'Pilihan Ganda',
      instruction: 'Pilihlah salah satu jawaban yang paling tepat dengan memberi tanda silang (X)!',
    },
    isian_singkat: {
      label: 'B.',
      title: 'Isian Singkat',
      instruction: 'Isilah titik-titik di bawah ini dengan jawaban bahasa Arab yang tepat!',
    },
    essay: {
      label: 'C.',
      title: 'Essay (Uraian)',
      instruction: 'Jawablah pertanyaan-pertanyaan berikut ini dengan benar dan jelas!',
    },
  },
  scores: {
    pilihan_ganda: 10,
    isian_singkat: 10,
    essay: 20,
  },
  numberingMode: 'angka_arab',
  mcOptionLayout: 'two_rows',
  paperSize: 'A4',
  questions: [
    // ================= A. PILIHAN GANDA (4 aktif = 40 poin + 1 cadangan) =================
    {
      id: 'pg-1',
      type: 'pilihan_ganda',
      topic: 'Lingkungan Sekolah',
      promptArabic: 'أَيْنَ يَتَعَلَّمُ التَّلَامِيذُ فِي المَدْرَسَةِ؟',
      options: [
        { key: 'أ', text: 'فِي الفَصْلِ' },
        { key: 'ب', text: 'فِي المَطْبَخِ' },
        { key: 'ج', text: 'فِي السُّوقِ' },
        { key: 'د', text: 'فِي المَلْعَبِ' },
      ],
      answerKey: 'أ',
      explanationLatin:
        'Artinya: "Di mana para murid belajar di sekolah?" Jawaban tepat adalah أ (فِي الفَصْلِ = di dalam kelas).',
      includedInExam: true,
      order: 1,
    },
    {
      id: 'pg-2',
      type: 'pilihan_ganda',
      topic: 'Peralatan Sekolah',
      promptArabic: 'هٰذَا .......، نَكْتُبُ بِهِ عَلَى السَّبُّورَةِ.',
      options: [
        { key: 'أ', text: 'مِمْسَحَةٌ' },
        { key: 'ب', text: 'طَبَاشِيرُ' },
        { key: 'ج', text: 'حَقِيبَةٌ' },
        { key: 'د', text: 'كُرْسِيٌّ' },
      ],
      answerKey: 'ب',
      explanationLatin:
        'Artinya: "Ini ......., kita menulis dengannya di papan tulis." Jawaban tepat adalah ب (طَبَاشِيرُ = kapur tulis).',
      includedInExam: true,
      order: 2,
    },
    {
      id: 'pg-3',
      type: 'pilihan_ganda',
      topic: 'Sapaan (At-Tahiyyat)',
      promptArabic: 'مَاذَا تَقُولُ إِذَا لَقِيتَ أُسْتَاذَكَ فِي الصَّبَاحِ؟',
      options: [
        { key: 'أ', text: 'مَسَاءُ الخَيْرِ' },
        { key: 'ب', text: 'لَيْلَةٌ سَعِيدَةٌ' },
        { key: 'ج', text: 'صَبَاحُ الخَيْرِ' },
        { key: 'د', text: 'إِلَى اللِّقَاءِ' },
      ],
      answerKey: 'ج',
      explanationLatin:
        'Artinya: "Apa yang kamu ucapkan jika bertemu ustadzmu di pagi hari?" Jawaban tepat adalah ج (صَبَاحُ الخَيْرِ = selamat pagi).',
      includedInExam: true,
      order: 3,
    },
    {
      id: 'pg-4',
      type: 'pilihan_ganda',
      topic: 'Nama Hewan (Al-Hayawanat)',
      promptArabic: 'أَيُّ حَيَوَانٍ يَعِيشُ فِي المَاءِ؟',
      options: [
        { key: 'أ', text: 'الأَسَدُ' },
        { key: 'ب', text: 'الجَمَلُ' },
        { key: 'ج', text: 'الطَّائِرُ' },
        { key: 'د', text: 'السَّمَكُ' },
      ],
      answerKey: 'د',
      explanationLatin:
        'Artinya: "Hewan manakah yang hidup di air?" Jawaban tepat adalah د (السَّمَكُ = ikan).',
      includedInExam: true,
      order: 4,
    },
    {
      id: 'pg-5',
      type: 'pilihan_ganda',
      topic: 'Lingkungan Sekolah',
      promptArabic: 'نَقْرَأُ الكُتُبَ وَنَسْتَعِيرُهَا فِي .......',
      options: [
        { key: 'أ', text: 'المَكْتَبَةِ' },
        { key: 'ب', text: 'المَقْصَفِ' },
        { key: 'ج', text: 'الحَمَّامِ' },
        { key: 'د', text: 'السَّاحَةِ' },
      ],
      answerKey: 'أ',
      explanationLatin:
        'Soal cadangan bank soal. Artinya: "Kita membaca buku dan meminjamnya di ......." Jawaban tepat adalah أ (المَكْتَبَةِ = perpustakaan).',
      includedInExam: false,
      order: 5,
    },

    // ================= B. ISIAN SINGKAT (2 aktif = 20 poin + 1 cadangan) =================
    {
      id: 'is-1',
      type: 'isian_singkat',
      topic: 'Sapaan (At-Tahiyyat)',
      promptArabic: 'جَوَابُ «كَيْفَ حَالُكَ؟» هُوَ .......',
      answerKey: 'بِخَيْرٍ وَالحَمْدُ لِلّٰهِ',
      acceptedAlternatives: ['بِخَيْرٍ', 'أَنَا بِخَيْرٍ', 'الحَمْدُ لِلّٰهِ'],
      explanationLatin:
        'Jawaban sapaan "Bagaimana kabarmu?" adalah "بِخَيْرٍ وَالحَمْدُ لِلّٰهِ" (Baik, alhamdulillah) atau "بِخَيْرٍ".',
      includedInExam: true,
      order: 1,
    },
    {
      id: 'is-2',
      type: 'isian_singkat',
      topic: 'Kegiatan di Kelas',
      promptArabic: 'يَشْرَحُ الأُسْتَاذُ الدَّرْسَ أَمَامَ .......',
      answerKey: 'الفَصْلِ',
      acceptedAlternatives: ['التَّلَامِيذِ', 'الطُّلَّابِ'],
      explanationLatin:
        'Artinya: "Ustadz menjelaskan pelajaran di depan ......." Jawaban tepat: الفَصْلِ (kelas) atau التَّلَامِيذِ (para murid).',
      includedInExam: true,
      order: 2,
    },
    {
      id: 'is-3',
      type: 'isian_singkat',
      topic: 'Warna (Al-Alwan)',
      promptArabic: 'لَوْنُ الوَرَقِ فِي الدَّفْتَرِ هُوَ .......',
      answerKey: 'أَبْيَضُ',
      acceptedAlternatives: ['الأَبْيَضُ'],
      explanationLatin:
        'Soal cadangan bank soal. Artinya: "Warna kertas di buku tulis adalah ......." Jawaban tepat: أَبْيَضُ (putih).',
      includedInExam: false,
      order: 3,
    },

    // ================= C. ESSAY (2 aktif = 40 poin + 1 cadangan) =================
    {
      id: 'es-1',
      type: 'essay',
      topic: 'Peralatan Sekolah',
      promptArabic: 'اُكْتُبْ ثَلَاثَ أَدَوَاتٍ مَدْرَسِيَّةٍ بِاللُّغَةِ العَرَبِيَّةِ مَعَ الشَّكْلِ!',
      answerKey: '١. قَلَمٌ    ٢. كِتَابٌ    ٣. حَقِيبَةٌ',
      explanationLatin:
        'Pedoman penskoran (maks 20 poin): Menyebutkan 3 peralatan sekolah benar beserta harakat = 20 poin; 2 kata benar = 14 poin; 1 kata benar = 7 poin. Contoh lain yang diterima: مِسْطَرَةٌ، دَفْتَرٌ، مِمْحَاةٌ.',
      includedInExam: true,
      order: 1,
    },
    {
      id: 'es-2',
      type: 'essay',
      topic: 'Menyusun Kalimat',
      promptArabic: 'رَتِّبِ الكَلِمَاتِ الآتِيَةَ لِتَكُونَ جُمْلَةً مُفِيدَةً: (المَدْرَسَةِ – إِلَى – أَحْمَدُ – يَذْهَبُ)',
      answerKey: 'يَذْهَبُ أَحْمَدُ إِلَى المَدْرَسَةِ.',
      acceptedAlternatives: ['أَحْمَدُ يَذْهَبُ إِلَى المَدْرَسَةِ.'],
      explanationLatin:
        'Pedoman penskoran (maks 20 poin): Susunan kalimat fi\'liyyah (يَذْهَبُ أَحْمَدُ إِلَى المَدْرَسَةِ) atau ismiyyah (أَحْمَدُ يَذْهَبُ إِلَى المَدْرَسَةِ) lengkap harakat = 20 poin; susunan tepat tanpa harakat lengkap = 15 poin.',
      includedInExam: true,
      order: 2,
    },
    {
      id: 'es-3',
      type: 'essay',
      topic: 'Perkenalan (At-Ta\'aruf)',
      promptArabic: 'اُكْتُبْ تَعَارُفًا قَصِيرًا عَنْ نَفْسِكَ بِاللُّغَةِ العَرَبِيَّةِ (الِاسْمُ وَالفَصْلُ)!',
      answerKey: 'اِسْمِي زَيْدٌ، أَنَا تِلْمِيذٌ فِي الفَصْلِ الثَّالِثِ.',
      explanationLatin:
        'Soal cadangan bank soal. Pedoman penskoran (maks 20 poin): Menyebutkan nama (10 poin) dan kelas (10 poin) dalam kalimat bahasa Arab yang benar.',
      includedInExam: false,
      order: 3,
    },
  ],
};
