'use strict';
var APP_BUILD = 'v13 - 2026-12-22';
/*
 * Madhina Rice Mill - app logic
 * -----------------------------
 * All money maths lives in calc.js (tested). This file only does:
 *   storage, DOM rendering, and event wiring.
 *
 * DATA MODEL - one entry is:
 *   { id: string, date: 'YYYY-MM-DD', type: string,
 *     paise: integer, expenseType?: string, note?: string, createdAt: number }
 *
 * Storage: localStorage under one key, so a single JSON read gets everything
 * and a backup is a single string. If localStorage is unavailable (private
 * mode, blocked cookies) the app still works in memory and tells the user.
 */
(function () {
  'use strict';

  var C = window.RiceMillCalc;
  var STORAGE_KEY = 'madhina-rice-mill:v1';
  var APP_VERSION = 1;

  /* ================================================================ *
   * State
   * ================================================================ */

  var state = {
    entries: [],
    rangeKey: 'thisMonth',
    customFrom: null,
    customTo: null,
    editingId: null,
    statementMonth: null,
    ledgerMonth: null,      // 'YYYY-MM' shown in the Records ledger
    statsMonth: null,       // 'YYYY-MM' shown in Stats
    statsSide: 'costs',     // which side of the P&L the donut charts
    screen: 'ledger',       // 'ledger' | 'stats' | 'statement' | 'export'
    search: '',             // free text over notes, names and amounts
    filter: 'all',          // 'all' | 'in' | 'out' | 'expense'
    visibleMonths: 3,       // how many month groups are rendered
    exportFrom: null,       // 'YYYY-MM-DD'
    exportTo: null,
    lastPdf: null,          // { blob, filename, label } for the share sheet
    openDay: null,          // 'YYYY-MM-DD' shown in the day detail sheet
    dayShift: 0,            // index offset when stepping through a month
    dayList: [],            // the dates being stepped through
    linesMonth: null,       // 'YYYY-MM' shown on the Lines screen
    linesView: 'compare',   // 'compare' | 'share'
    linePick: 'rice',       // which line report to share
    draftType: 'sale',
    draftExpenseType: 'Electricity',
    draftCustomName: '',
    storageOk: true,
    lang: 'en',              // 'en' | 'ta'
    parentMode: false        // view-only mode for parents
  };

  var storageAvailable = (function () {
    try {
      var k = '__probe__';
      window.localStorage.setItem(k, '1');
      window.localStorage.removeItem(k);
      return true;
    } catch (e) {
      return false;
    }
  })();

  /* ================================================================ *
   * Language (English / Tamil)
   *
   * English stays the default and every English string stays exactly as
   * it is. In Tamil mode the text on screen is swapped for the Tamil
   * text below, and swapped back exactly when English is chosen again.
   * ================================================================ */

  var KEY_LANG = 'madhina-rice-mill:lang';
  var KEY_PARENT = 'madhina-rice-mill:parentsMode';
  var KEY_PIN = 'madhina-rice-mill:parentPin';

  function readPref(key) {
    if (!storageAvailable) return null;
    try { return window.localStorage.getItem(key); } catch (e) { return null; }
  }

  function writePref(key, val) {
    if (!storageAvailable) return;
    try { window.localStorage.setItem(key, val); } catch (e) { /* private mode */ }
  }

  var TA_TEXT = {
    'Madhina Rice Mill': '\u0BAE\u0BA4\u0BBF\u0BA9\u0BBE \u0B85\u0BB0\u0BBF\u0B9A\u0BBF \u0B86\u0BB2\u0BC8',
    'Daily running & P&L': '\u0BA4\u0BBF\u0BA9\u0B9A\u0BB0\u0BBF \u0BB5\u0BB0\u0BB5\u0BC1-\u0B9A\u0BC6\u0BB2\u0BB5\u0BC1 & \u0BB2\u0BBE\u0BAA\u0BAE\u0BCD',
    'Daily running & P&amp;L': '\u0BA4\u0BBF\u0BA9\u0B9A\u0BB0\u0BBF \u0BB5\u0BB0\u0BB5\u0BC1-\u0B9A\u0BC6\u0BB2\u0BB5\u0BC1 & \u0BB2\u0BBE\u0BAA\u0BAE\u0BCD',
    'Today': '\u0B87\u0BA9\u0BCD\u0BB1\u0BC1',
    "Today's profit / loss": '\u0B87\u0BA9\u0BCD\u0BB1\u0BC8\u0BAF \u0BB2\u0BBE\u0BAA\u0BAE\u0BCD / \u0BA8\u0B9F\u0BCD\u0B9F\u0BAE\u0BCD',
    'Money in': '\u0BB5\u0BB0\u0BB5\u0BC1',
    'Money out': '\u0B9A\u0BC6\u0BB2\u0BB5\u0BC1',
    'Entries': '\u0BAA\u0BA4\u0BBF\u0BB5\u0BC1\u0B95\u0BB3\u0BCD',
    'Show records from other days': '\u0BAE\u0BB1\u0BCD\u0BB1 \u0BA8\u0BBE\u0B9F\u0BCD\u0B95\u0BB3\u0BBF\u0BA9\u0BCD \u0BAA\u0BA4\u0BBF\u0BB5\u0BC1\u0B95\u0BB3\u0BC8\u0B95\u0BCD \u0B95\u0BBE\u0B9F\u0BCD\u0B9F\u0BC1',
    "Add today's record": '\u0B87\u0BA9\u0BCD\u0BB1\u0BC8\u0BAF \u0BAA\u0BA4\u0BBF\u0BB5\u0BC8\u0B9A\u0BCD \u0B9A\u0BC7\u0BB0\u0BCD',
    'Add': '\u0B9A\u0BC7\u0BB0\u0BCD',
    'Tap a type to enter an amount': '\u0BA4\u0BCA\u0B95\u0BC8\u0BAF\u0BC8 \u0B89\u0BB3\u0BCD\u0BB3\u0BBF\u0B9F \u0B92\u0BB0\u0BC1 \u0BB5\u0B95\u0BC8\u0BAF\u0BBF\u0BA9\u0BCD \u0BA4\u0B9F\u0BCD\u0B9F\u0BB5\u0BC1\u0BAE\u0BCD',
    'Records': '\u0BAA\u0BA4\u0BBF\u0BB5\u0BC1\u0B95\u0BB3\u0BCD',
    'Stats': '\u0BAA\u0BC1\u0BB3\u0BCD\u0BB3\u0BBF\u0BB5\u0BBF\u0BB5\u0BB0\u0BAE\u0BCD',
    'Sheet': '\u0B85\u0BB1\u0BBF\u0B95\u0BCD\u0B95\u0BC8',
    'Lines': '\u0BB5\u0BB0\u0BBF\u0B95\u0BB3\u0BCD',
    'Share': '\u0BAA\u0B95\u0BBF\u0BB0\u0BCD',
    'Backup': '\u0B95\u0BBE\u0BAA\u0BCD\u0BAA\u0BC1\u0BAA\u0BCD \u0BAA\u0BBF\u0BB0\u0BA4\u0BBF',
    'Later': '\u0BAA\u0BBF\u0BA9\u0BCD\u0BA9\u0BB0\u0BCD',
    'All': '\u0B85\u0BA9\u0BC8\u0BA4\u0BCD\u0BA4\u0BC1\u0BAE\u0BCD',
    'Expenses': '\u0B9A\u0BC6\u0BB2\u0BB5\u0BC1\u0B95\u0BB3\u0BCD',
    'Show older records': '\u0BAA\u0BB4\u0BC8\u0BAF \u0BAA\u0BA4\u0BBF\u0BB5\u0BC1\u0B95\u0BB3\u0BC8\u0B95\u0BCD \u0B95\u0BBE\u0B9F\u0BCD\u0B9F\u0BC1',
    'Profit & Loss': '\u0BB2\u0BBE\u0BAA\u0BAE\u0BCD & \u0BA8\u0B9F\u0BCD\u0B9F\u0BAE\u0BCD',
    'Profit &amp; Loss': '\u0BB2\u0BBE\u0BAA\u0BAE\u0BCD & \u0BA8\u0B9F\u0BCD\u0B9F\u0BAE\u0BCD',
    'Yesterday': '\u0BA8\u0BC7\u0BB1\u0BCD\u0BB1\u0BC1',
    'This month': '\u0B87\u0BA8\u0BCD\u0BA4 \u0BAE\u0BBE\u0BA4\u0BAE\u0BCD',
    'Last month': '\u0B95\u0B9F\u0BA8\u0BCD\u0BA4 \u0BAE\u0BBE\u0BA4\u0BAE\u0BCD',
    '7 days': '7 \u0BA8\u0BBE\u0B9F\u0BCD\u0B95\u0BB3\u0BCD',
    'From': '\u0B87\u0BB0\u0BC1\u0BA8\u0BCD\u0BA4\u0BC1',
    'To': '\u0BB5\u0BB0\u0BC8',
    'Net result': '\u0BA8\u0BBF\u0B95\u0BB0 \u0BAE\u0BC1\u0B9F\u0BBF\u0BB5\u0BC1',
    'Revenue': '\u0BB5\u0BB0\u0BC1\u0BB5\u0BBE\u0BAF\u0BCD',
    'Costs': '\u0B9A\u0BC6\u0BB2\u0BB5\u0BC1\u0B95\u0BB3\u0BCD',
    'Total in': '\u0BAE\u0BCA\u0BA4\u0BCD\u0BA4 \u0BB5\u0BB0\u0BB5\u0BC1',
    'Total out': '\u0BAE\u0BCA\u0BA4\u0BCD\u0BA4 \u0B9A\u0BC6\u0BB2\u0BB5\u0BC1',
    'Rice mill sales': '\u0B85\u0BB0\u0BBF\u0B9A\u0BBF \u0B86\u0BB2\u0BC8 \u0BB5\u0BBF\u0BB1\u0BCD\u0BAA\u0BA9\u0BC8',
    'Husk sold': '\u0B89\u0BAE\u0BBF \u0BB5\u0BBF\u0BB1\u0BCD\u0BAA\u0BA9\u0BC8',
    'Oil cake sold': '\u0BAA\u0BC1\u0BA3\u0BCD\u0BA3\u0BBE\u0B95\u0BCD\u0B95\u0BC1 \u0BB5\u0BBF\u0BB1\u0BCD\u0BAA\u0BA9\u0BC8',
    'Husk bought': '\u0B89\u0BAE\u0BBF \u0BB5\u0BBE\u0B99\u0BCD\u0B95\u0BC1\u0BA4\u0BB2\u0BCD',
    'Sales': '\u0BB5\u0BBF\u0BB1\u0BCD\u0BAA\u0BA9\u0BC8',
    'Husk sale': '\u0B89\u0BAE\u0BBF \u0BB5\u0BBF\u0BB1\u0BCD\u0BAA\u0BA9\u0BC8',
    'Oil cake': '\u0BAA\u0BC1\u0BA3\u0BCD\u0BA3\u0BBE\u0B95\u0BCD\u0B95\u0BC1',
    'Husk buy': '\u0B89\u0BAE\u0BBF \u0BB5\u0BBE\u0B99\u0BCD\u0B95\u0BC1\u0BA4\u0BB2\u0BCD',
    'Expense': '\u0B9A\u0BC6\u0BB2\u0BB5\u0BC1',
    'Statistics': 'புள்ளிவிவரங்கள்',
    'Previous month': 'முந்தைய மாதம்',
    'Next month': 'அடுத்த மாதம்',
    'Where money went': 'பணம் எங்கே சென்றது',
    'Where money came from': 'பணம் எங்கிருந்து வந்தது',
    'No records in this month yet.': 'இந்த மாதத்தில் இன்னும் பதிவுகள் இல்லை.',
    'Vs last month': 'கடந்த மாதத்துடன்',
    'Day by day': 'நாள் வாரியாக',
    'No entries in this month yet.': 'இந்த மாதத்தில் இன்னும் பதிவுகள் இல்லை.',
    'Best and quietest days': 'சிறந்த மற்றும் அமைதியான நாட்கள்',
    'Last 6 months': 'கடந்த 6 மாதங்கள்',
    '6 months': '6 மாதங்கள்',
    'Net profit each month. Taller is better; a red bar is a loss.': 'ஒவ்வொரு மாத லாபமும். உயரமான கம்பி சிறந்தது; சிவப்பு கம்பி நட்டம்.',
    'Report by line': 'வரி வாரியான அறிக்கை',
    'The mill earns in three separate ways. Each one gets its own profit and loss, so you can see which is actually working.': 'ஆலை மூன்று வழிகளில் வருமானம் ஈட்டுகிறது. ஒவ்வொன்றுக்கும் தனி லாபம்-நட்டம் உண்டு.',
    'Compare': 'ஒப்பிடு',
    'Share of profit': 'லாபப் பங்கு',
    'How this adds up': 'இது எப்படி கூடுகிறது',
    'Husk — bought vs sold': 'உமி — வாங்கியது மற்றும் விற்றது',
    'Husk stock — all time': 'உமி இருப்பு — மொத்தம்',
    'Share a line report': 'வரி அறிக்கையைப் பகிர்',
    'Rice': 'அரிசி',
    'Husk': 'உமி',
    'All three': 'மூன்றும்',
    'Husk detail': 'உமி விவரம்',
    'Share this report': 'இந்த அறிக்கையைப் பகிர்',
    'Share a PDF report': 'PDF அறிக்கையைப் பகிர்',
    'Last 7 days': 'கடந்த 7 நாட்கள்',
    'Last 30 days': 'கடந்த 30 நாட்கள்',
    'Everything': 'அனைத்தும்',
    'Share PDF': 'PDF பகிர்',
    'Spreadsheet': 'விரிதாள்',
    'A CSV opens in Excel or Google Sheets, for the accountant.': 'CSV கணக்காளருக்கு Excel அல்லது Google Sheets இல் திறக்கும்.',
    'Download CSV for the same dates': 'இதே தேதிகளுக்கு CSV பதிவிறக்கம்',
    'Monthly statement': 'மாதாந்திர அறிக்கை',
    'Tap any day to see everything recorded that day.': 'அந்த நாளின் அனைத்தையும் பார்க்க நாளைத் தட்டவும்.',
    'Monthly Profit & Loss Statement': 'மாதாந்திர லாபம் & நட்ட அறிக்கை',
    'Monthly Profit &amp; Loss Statement': 'மாதாந்திர லாபம் & நட்ட அறிக்கை',
    'Date': 'தேதி',
    'Net': 'நிகரம்',
    'Add record': 'பதிவு சேர்',
    'Edit record': 'பதிவைத் திருத்து',
    'Type': 'வகை',
    'Kind of expense': 'செலவு வகை',
    'Name it': 'பெயரிடு',
    '(yours)': '(உங்களது)',
    'Saved as its own line in the report.': 'அறிக்கையில் தனி வரியாகச் சேமிக்கப்படும்.',
    'Quantity': 'அளவு',
    'Rate': 'விலை',
    'per kg': 'ஒரு கி.கி',
    'Amount': 'தொகை',
    'Amount (calculated)': 'தொகை (கணக்கிடப்பட்டது)',
    'Note': 'குறிப்பு',
    '(optional)': '(விருப்பம்)',
    'Delete': 'நீக்கு',
    'Save': 'சேமி',
    'Update': 'புதுப்பி',
    'Day': 'நாள்',
    'Share this day': 'இந்த நாளைப் பகிர்',
    'Data': 'தரவு',
    'Records are saved on this device only. Nothing is uploaded. Take a backup regularly.': 'பதிவுகள் இந்த சாதனத்தில் மட்டுமே சேமிக்கப்படும். எதுவும் பதிவேற்றப்படாது. தொடர்ந்து காப்புப் பிரதி எடுக்கவும்.',
    'Parents Mode': 'பெற்றோர் பயன்முறை',
    'A view-only mode to show your records to parents. Add, edit and delete are hidden.': 'பெற்றோருக்கு பதிவுகளைக் காட்ட பார்வை மட்டும் பயன்முறை. சேர், திருத்து, நீக்கு மறைக்கப்படும்.',
    'Save PIN': 'PIN சேமி',
    'Open Parents Mode': 'பெற்றோர் பயன்முறையைத் திற',
    'Download backup file': 'காப்புப் பிரதி கோப்பை பதிவிறக்கு',
    'Export all records to CSV': 'அனைத்து பதிவுகளையும் CSV ஆக ஏற்றுமதி',
    'Restore from backup': 'காப்புப் பிரதியிலிருந்து மீட்டெடு',
    'Check for a new version': 'புதிய பதிப்பைச் சரிபார்',
    'Delete all records': 'அனைத்து பதிவுகளையும் நீக்கு',
    'This cannot be undone. Download a backup first.': 'இதை மீட்டெடுக்க முடியாது. முதலில் காப்புப் பிரதி எடுக்கவும்.',
    'Close': 'மூடு',
    'Exit Parents Mode': 'பெற்றோர் பயன்முறையிலிருந்து வெளியேறு',
    'Enter the PIN to go back to editing.': 'திருத்தத்திற்குத் திரும்ப PIN ஐ உள்ளிடவும்.',
    'Cancel': 'ரத்து',
    'Unlock': 'திற',
    'Profit today': 'இன்று லாபம்',
    'Loss today': 'இன்று நட்டம்',
    'Break even today': 'இன்று சமநிலை',
    'No records yet today': 'இன்று இன்னும் பதிவு இல்லை',
    'Nothing recorded yet.': 'இன்னும் எதுவும் பதிவு செய்யப்படவில்லை.',
    'Net for the day': 'நாளின் நிகரம்',
    'Quantity moved': 'நகர்ந்த அளவு',
    'Nothing recorded': 'எதுவும் பதிவு இல்லை',
    'Bought': 'வாங்கியது',
    'Sold': 'விற்றது',
    'Kept': 'மீதம்',
    'Buying rate': 'வாங்கும் விலை',
    'Selling rate': 'விற்கும் விலை',
    'Profit per 1 kg': 'ஒரு கி.கி லாபம்',
    'Bought kg': 'வாங்கிய கி.கி',
    'Bought Rs': 'வாங்கிய ரூ.',
    'Buy rate': 'வாங்கும் விலை',
    'Sold kg': 'விற்ற கி.கி',
    'Sold Rs': 'விற்ற ரூ.',
    'Sell rate': 'விற்கும் விலை',
    'Kept Rs': 'மீத ரூ.',
    'TOTAL': 'மொத்தம்',
    'Still in stock': 'இருப்பில் உள்ளது',
    'Shortfall': 'பற்றாக்குறை',
    'Saved': 'சேமிக்கப்பட்டது',
    'Language / மொழி': 'Language / மொழி',
    'Search a note, a name or an amount': 'குறிப்பு, பெயர் அல்லது தொகையைத் தேடு',
    'Exit PIN (optional)': 'வெளியேறும் PIN (விருப்பம்)',
    'e.g. Diesel, Tractor hire': 'எ.கா. டீசல், டிராக்டர் வாடகை',
    'e.g. tractor hire': 'எ.கா. டிராக்டர் வாடகை',
    'Parents Mode · View only': 'பெற்றோர் பயன்முறை · பார்வை மட்டும்',
    'Exit': 'வெளியேறு',
    'Parents Mode on - view only': 'பெற்றோர் பயன்முறை இயக்கத்தில் - பார்வை மட்டும்',
    'Parents Mode closed': 'பெற்றோர் பயன்முறை மூடப்பட்டது',
    'Exit PIN saved': 'வெளியேறும் PIN சேமிக்கப்பட்டது',
    'Exit PIN removed': 'வெளியேறும் PIN நீக்கப்பட்டது',
    'PIN must be 4 to 6 digits': 'PIN 4 முதல் 6 இலக்கங்கள் இருக்க வேண்டும்',
    'Wrong PIN. Try again.': 'தவறான PIN. மீண்டும் முயற்சிக்கவும்.',
    'View only in Parents Mode': 'பெற்றோர் பயன்முறையில் பார்வை மட்டும்',
    'CSV downloaded': 'CSV பதிவிறக்கப்பட்டது',
    'Backup downloaded': 'காப்புப் பிரதி பதிவிறக்கப்பட்டது',
    'PDF shared': 'PDF பகிரப்பட்டது',
    'PDF saved to downloads': 'PDF பதிவிறக்கங்களில் சேமிக்கப்பட்டது',
    'Saved to downloads': 'பதிவிறக்கங்களில் சேமிக்கப்பட்டது',
    'Shared': 'பகிரப்பட்டது',
    'All records exported': 'அனைத்து பதிவுகளும் ஏற்றுமதி செய்யப்பட்டன',
    'All records deleted': 'அனைத்து பதிவுகளும் நீக்கப்பட்டன',
    'Statement downloaded': 'அறிக்கை பதிவிறக்கப்பட்டது',
    'no husk yet': 'இன்னும் உமி இல்லை',
    'adds up': 'கூடுகிறது',
    'does not add up': 'கூடவில்லை',
    /* static sentences rebuilt or shown on demand */
    'Profit & Loss calculation': 'லாபம் & நட்ட கணக்கீடு',
    'Money in (revenue)': 'வரவு (வருவாய்)',
    'Money out (costs)': 'செலவு (செலவுகள்)',
    'Net profit': 'நிகர லாபம்',
    'Husk trade': 'உமி வணிகம்',
    'Best day': 'சிறந்த நாள்',
    'Quietest day': 'அமைதியான நாள்',
    'Average per day': 'நாள் சராசரி',
    'Average / day': 'சராசரி / நாள்',
    'Days worked': 'வேலை செய்த நாட்கள்',
    'Net P&L': 'நிகர லாபம்/நட்டம்',
    'Expenses by kind': 'வகை வாரியான செலவுகள்',
    'No records yet. Tap + to add the first one.': 'இன்னும் பதிவுகள் இல்லை. முதல் பதிவைச் சேர்க்க + தட்டவும்.',
    'No record matches that search.': 'அந்தத் தேடலுக்கு பொருந்தும் பதிவு இல்லை.',
    'No records match. Try a different word or filter.': 'பொருந்தும் பதிவுகள் இல்லை. வேறு வார்த்தை அல்லது வடிகட்டியை முயற்சிக்கவும்.',
    'current': 'தற்போதைய',
    'Open in Stats': 'புள்ளிவிவரங்களில் திற',
    'Share this month': 'இந்த மாதத்தைப் பகிர்',
    'no last month': 'கடந்த மாதம் இல்லை',
    'no change': 'மாற்றம் இல்லை',
    'up': 'உயர்வு',
    'down': 'வீழ்ச்சி',
    'same': 'சமம்',
    'The net is the same as last month.': 'நிகரம் கடந்த மாதத்தைப் போலவே உள்ளது.',
    'Last month ended at zero, so there is no percentage to give.': 'கடந்த மாதம் பூஜ்யத்தில் முடிந்தது, சதவீதம் கணக்கிட முடியாது.',
    'No days recorded this month.': 'இந்த மாதத்தில் நாட்கள் எதுவும் பதிவாகவில்லை.',
    'See the days': 'நாட்களைப் பார்',
    'The three lines cancel out this month, so there is no share to show.': 'இந்த மாதம் மூன்று வரிகளும் சமநிலையில் உள்ளன, பங்கு காட்ட எதுவும் இல்லை.',
    'Net for the month': 'மாத நிகரம்',
    'shared': 'பொது',
    'These figures do not reconcile. Please send a backup file so this can be checked.': 'இந்த எண்கள் பொருந்தவில்லை. சரிபார்க்க காப்புப் பிரதி கோப்பை அனுப்பவும்.',
    'No husk bought or sold yet, so there is no stock to show.': 'இன்னும் உமி வாங்கவும் இல்லை விற்கவும் இல்லை, எனவே இருப்பு காட்ட எதுவும் இல்லை.',
    'in stock': 'இருப்பில்',
    'from stock': 'இருப்பிலிருந்து',
    'all sold': 'அனைத்தும் விற்றது',
    'one PDF each': 'ஒவ்வொன்றும் ஒரு PDF',
    'Profit / kg': 'லாபம் / கி.கி',
    'Profit on sold': 'விற்பனை லாபம்',
    'No husk bought or sold this month.': 'இந்த மாதம் உமி வாங்கவும் இல்லை விற்கவும் இல்லை.',
    'No records between those dates. Choose a wider range.': 'அந்த தேதிகளுக்கு இடையே பதிவுகள் இல்லை. பெரிய காலத்தைத் தேர்ந்தெடு.',
    'Preparing...': 'தயாராகிறது...',
    'Checking...': 'சரிபார்க்கிறது...',
    'There is nothing to share in that range.': 'அந்த காலத்தில் பகிர எதுவும் இல்லை.',
    'Could not build the PDF': 'PDF உருவாக்க முடியவில்லை',
    'Could not refresh': 'புதுப்பிக்க முடியவில்லை',
    'Reloading the newest version...': 'புதிய பதிப்பு மீண்டும் ஏற்றப்படுகிறது...',
    'This browser cannot refresh the app itself - close and reopen it': 'இந்த உலாவி செயலியைத் தானாக புதுப்பிக்க முடியாது - மூடி மீண்டும் திறக்கவும்',
    'net': 'நிகரம்',
    'last saved': 'கடைசி சேமிப்பு',
    'saved': 'சேமிக்கப்பட்டது',
    'Other': 'மற்றவை',
    'Version': 'பதிப்பு',
    'Quantity × Rate': 'அளவு × விலை',
    'Your own expense name': 'உங்கள் சொந்த செலவு பெயர்',
    'Everything bought has been sold - nothing left in the godown.': 'வாங்கிய அனைத்தும் விற்றுவிட்டது - குடோனில் எதுவும் மீதமில்லை.',
    'These records live only on this phone. Download a backup so they can never be lost.': 'இந்த பதிவுகள் இந்த போனில் மட்டுமே உள்ளன. இழக்காமல் இருக்க காப்புப் பிரதியை பதிவிறக்கவும்.',
    'Warning: this browser is blocking storage. Records will disappear when the page closes. Take a backup now.': 'எச்சரிக்கை: இந்த உலாவி சேமிப்பைத் தடுக்கிறது. பக்கம் மூடப்பட்டால் பதிவுகள் மறையும். இப்போது காப்புப் பிரதி எடுக்கவும்.',
    'Storage is blocked - take a backup after entering records': 'சேமிப்பு தடுக்கப்பட்டுள்ளது - பதிவுகளை உள்ளிட்ட பின் காப்புப் பிரதி எடுக்கவும்',
    'Really delete everything? This is permanent.': 'எல்லாவற்றையும் உண்மையில் நீக்கவா? இது நிரந்தரம்.',
    'Please choose a valid date': 'சரியான தேதியைத் தேர்ந்தெடுக்கவும்',
    'Enter the quantity': 'அளவை உள்ளிடவும்',
    'Use numbers only, e.g. 1250 or 1250.5': 'எண்கள் மட்டும், எ.கா. 1250 அல்லது 1250.5',
    'Enter the rate per kg': 'ஒரு கி.கி விலையை உள்ளிடவும்',
    'Use numbers only, e.g. 12.50': 'எண்கள் மட்டும், எ.கா. 12.50',
    'Quantity and rate give an amount of zero': 'அளவும் விலையும் சேர்ந்து பூஜ்ய தொகையைத் தருகிறது',
    'Enter an amount': 'தொகையை உள்ளிடவும்',
    'Use numbers only, e.g. 1250 or 1250.50': 'எண்கள் மட்டும், எ.கா. 1250 அல்லது 1250.50',
    'Amount must be more than zero': 'தொகை பூஜ்யத்தை விட அதிகமாக இருக்க வேண்டும்',
    'That amount looks too large': 'இந்த தொகை மிக அதிகமாக உள்ளது',
    'Type a name for this expense, or pick another kind': 'இந்த செலவுக்கு பெயர் தட்டவும் அல்லது வேறு வகையைத் தேர்ந்தெடுக்கவும்',
    'Saved for now, but this device could not store it': 'இப்போதைக்கு சேமிக்கப்பட்டது, ஆனால் இந்த சாதனத்தால் சேமிக்க முடியவில்லை',
    'That file is not a valid backup': 'அந்த கோப்பு சரியான காப்புப் பிரதி அல்ல',
    'No usable records found in that file': 'அந்த கோப்பில் பயன்படும் பதிவுகள் இல்லை',
    'Could not read that file': 'அந்த கோப்பை படிக்க முடியவில்லை',
    'The From date is after the To date': 'தொடக்க தேதி முடிவு தேதிக்கு பின் உள்ளது',
    'No records in this period': 'இந்த காலத்தில் பதிவுகள் இல்லை',
    'No records in that range': 'அந்த காலத்தில் பதிவுகள் இல்லை',
    'No records to export': 'ஏற்றுமதி செய்ய பதிவுகள் இல்லை',
    'No records to back up': 'காப்புப் பிரதி எடுக்க பதிவுகள் இல்லை',
    'There is nothing to delete': 'நீக்க எதுவும் இல்லை',
    'Record deleted': 'பதிவு நீக்கப்பட்டது',
    'Record restored': 'பதிவு மீட்டெடுக்கப்பட்டது',
    'Record updated': 'பதிவு புதுப்பிக்கப்பட்டது',
    /* short day and month names */
    'Sun': 'ஞாயிறு', 'Mon': 'திங்கள்', 'Tue': 'செவ்வாய்', 'Wed': 'புதன்',
    'Thu': 'வியாழன்', 'Fri': 'வெள்ளி', 'Sat': 'சனி',
    'Jan': 'ஜனவரி', 'Feb': 'பிப்ரவரி', 'Mar': 'மார்ச்', 'Apr': 'ஏப்ரல்',
    'May': 'மே', 'Jun': 'ஜூன்', 'Jul': 'ஜூலை', 'Aug': 'ஆகஸ்ட்',
    'Sep': 'செப்டம்பர்', 'Oct': 'அக்டோபர்', 'Nov': 'நவம்பர்',     'Dec': 'டிசம்பர்',
    /* static labels, expense kinds, business lines */
    'All records': 'அனைத்து பதிவுகள்',
    'Settings': 'அமைப்புகள்',
    'English': 'ஆங்கிலம்',
    'Print / PDF': 'அச்சிடு / PDF',
    'Report by business line': 'வணிக வரி வாரியான அறிக்கை',
    'Share a report': 'அறிக்கையைப் பகிர்',
    'Signature: ______________________': 'கையொப்பம்: ______________________',
    'Day by day records for the month': 'மாதத்தின் நாள் வாரியான பதிவுகள்',
    'Every record, newest first, grouped by month. Tap one to edit or delete it.': 'ஒவ்வொரு பதிவும், புதியது முதலில், மாதம் வாரியாக. திருத்த அல்லது நீக்க அதைத் தட்டவும்.',
    'Husk bought and sold, day by day': 'உமி வாங்கியது மற்றும் விற்றது, நாள் வாரியாக',
    'Across every record, not just this month: what was bought, what was sold, and what is still in the godown.': 'இந்த மாதம் மட்டுமின்றி அனைத்து பதிவுகளிலும்: எது வாங்கப்பட்டது, எது விற்கப்பட்டது, எது இன்னும் குடோனில் உள்ளது.',
    'Buying and selling are kept apart on purpose. Buying cheap and selling dear are different wins, and a single net figure hides both.': 'வாங்குவதும் விற்பதும் வேண்டுமென்றே தனியாக வைக்கப்பட்டுள்ளன. மலிவாக வாங்குவதும் விலைக்கு விற்பதும் வெவ்வேறு வெற்றிகள்; ஒரே நிகர எண் இரண்டையும் மறைக்கும்.',
    'Pick a line, check the figures, then share or save its PDF.': 'ஒரு வரியைத் தேர்ந்தெடு, எண்களைச் சரிபார், பின் அதன் PDF ஐப் பகிர் அல்லது சேமி.',
    'Pick any dates, check the preview, then share the PDF on WhatsApp or save it. Nothing is uploaded - the file is built on this phone.': 'எந்த தேதிகளையும் தேர்ந்தெடு, முன்னோட்டத்தைச் சரிபார், பின் PDF ஐ WhatsApp இல் பகிர் அல்லது சேமி. எதுவும் பதிவேற்றப்படாது - கோப்பு இந்த போனில் தயாராகிறது.',
    'All amounts in Indian Rupees. Records kept on a single device; figures are as entered.': 'அனைத்து தொகைகளும் இந்திய ரூபாயில். பதிவுகள் ஒரே சாதனத்தில்; எண்கள் உள்ளிட்டபடி.',
    'kg': 'கி.கி',
    'Diesel': 'டீசல்',
    'Electricity': 'மின்சாரம்',
    'Mechanic': 'மெக்கானிக்',
    'Service': 'சேவை',
    'Travel': 'பயணம்',
    'Tractor hire': 'டிராக்டர் வாடகை',
    'Paddy milled and sold': 'நெல் அரைத்து விற்பனை',
    'Rice husk sold': 'அரிசி உமி விற்பனை',
    'Coconut oil cake sold': 'தேங்காய் புண்ணாக்கு விற்பனை',
    'Money out: no money is paid out for oil cake on its own.': 'செலவு: புண்ணாக்குக்கு தனியாக பணம் எதுவும் செலவிடப்படுவதில்லை.'
  };

  /* Same map, with runs of whitespace collapsed, for multiline HTML text. */
  var TA_NORM = {};
  Object.keys(TA_TEXT).forEach(function (k) {
    var nk = k.replace(/\s+/g, ' ').trim();
    if (!Object.prototype.hasOwnProperty.call(TA_NORM, nk)) TA_NORM[nk] = TA_TEXT[k];
  });

  /* English patterns with numbers inside, translated by shape. */
  var TA_RULES = [
    [/^(\d+) records? in total$/, '$1 பதிவுகள் மொத்தம்'],
    [/^(\d+) shown$/, '$1 காட்டப்படுகிறது'],
    [/^(\d+) records?$/, '$1 பதிவுகள்'],
    [/^(\d+) record on another day — see below$/, 'வேறொரு நாளில் 1 பதிவு உள்ளது — கீழே பார்க்கவும்'],
    [/^(\d+) records on other days — see below$/, 'மற்ற நாட்களில் $1 பதிவுகள் உள்ளன — கீழே பார்க்கவும்'],
    [/^(\d+) entries?$/, '$1 பதிவுகள்'],
    [/^(\d+) days?$/, '$1 நாட்கள்'],
    [/^Margin ([\d.]+)%$/, 'விகிதம் $1%'],
    [/^Profit margin ([\d.]+)% of revenue$/, 'லாப விகிதம் வருவாயில் $1%'],
    [/^Loss margin ([\d.]+)% of revenue$/, 'நட்ட விகிதம் வருவாயில் $1%'],
    [/^Show older records \((\d+) more months?\)$/, 'பழைய பதிவுகளைக் காட்டு ($1 மாதங்கள் மேலும்)'],
    [/^Found in (\d+) months?$/, '$1 மாதங்களில் கிடைத்தது'],
    [/^Across (\d+) months? - newest first$/, '$1 மாதங்களில் - புதியது முதலில்'],
    [/^Records \((\d+)\)$/, 'பதிவுகள் ($1)'],
    [/^\+ (\d+) more · open the day$/, '+ $1 மேலும் · நாளைத் திற'],
    [/^\+ 1 more day in the PDF$/, '+ PDF இல் 1 நாள் மேலும்'],
    [/^Version (.+)$/, 'பதிப்பு $1']
  ];

  /* Attribute text (placeholders, labels). */
  var TA_ATTR = {
    'Download CSV backup': 'CSV காப்புப் பிரதியை பதிவிறக்கு',
    'Switch language': 'மொழியை மாற்று',
    'Data and settings': 'தரவு மற்றும் அமைப்புகள்',
    'Clear search': 'தேடலை அழி',
    'Search records': 'பதிவுகளைத் தேடு',
    'Screen': 'திரை',
    'Report period': 'அறிக்கை காலம்',
    'What to chart': 'வரைபடம்',
    'Choose month': 'மாதத்தைத் தேர்ந்தெடு',
    'View': 'பார்வை',
    'Language': 'மொழி',
    'Previous day': 'முந்தைய நாள்',
    'Next day': 'அடுத்த நாள்',
    'Add a record': 'பதிவு சேர்',
    'Exit PIN': 'வெளியேறும் PIN',
    'Download this month as a spreadsheet': 'இந்த மாதத்தை விரிதாளாக பதிவிறக்கு'
  };

  /* ---------------------------------------------------------------- *
   * Dates and dynamic sentences
   *
   * Numbers, money and dates inside a sentence are lifted out, so one
   * pattern covers every value: '3 records' and '12 records' share a key.
   * ---------------------------------------------------------------- */

  var TA_DOW = {
    Sun: 'ஞாயிறு', Mon: 'திங்கள்', Tue: 'செவ்வாய்', Wed: 'புதன்',
    Thu: 'வியாழன்', Fri: 'வெள்ளி', Sat: 'சனி'
  };

  var TA_MONTHS = {
    Jan: 'ஜனவரி', Feb: 'பிப்ரவரி', Mar: 'மார்ச்', Apr: 'ஏப்ரல்', May: 'மே', Jun: 'ஜூன்',
    Jul: 'ஜூலை', Aug: 'ஆகஸ்ட்', Sep: 'செப்டம்பர்', Oct: 'அக்டோபர்', Nov: 'நவம்பர்', Dec: 'டிசம்பர்',
    January: 'ஜனவரி', February: 'பிப்ரவரி', March: 'மார்ச்', April: 'ஏப்ரல்', June: 'ஜூன்',
    July: 'ஜூலை', August: 'ஆகஸ்ட்', September: 'செப்டம்பர்', October: 'அக்டோபர்',
    November: 'நவம்பர்', December: 'டிசம்பர்'
  };

  var TA_MON_ABBR = 'Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec';
  var TA_MON_FULL = 'January|February|March|April|May|June|July|August|September|October|November|December';
  var TA_DOW_ABBR = 'Sun|Mon|Tue|Wed|Thu|Fri|Sat';

  var TA_TOKEN_SRC = [
    '(?:' + TA_DOW_ABBR + '), \\d{1,2} (?:' + TA_MON_ABBR + ') \\d{4} (?:to|–) (?:' + TA_DOW_ABBR + '), \\d{1,2} (?:' + TA_MON_ABBR + ') \\d{4}',
    '(?:' + TA_MON_FULL + ') \\d{4} \\(to \\d{1,2} (?:' + TA_MON_ABBR + ')\\)',
    '(?:' + TA_DOW_ABBR + '), \\d{1,2} (?:' + TA_MON_ABBR + ')(?: \\d{4})?',
    '\\d{1,2} (?:' + TA_MON_ABBR + ')(?: \\d{4})?',
    '(?:' + TA_MON_FULL + ') \\d{4}',
    '[+\\-]?₹[\\d,]+(?:\\.\\d+)?',
    '[+\\-]?,?\\d[\\d,]*(?:\\.\\d+)?'
  ].join('|');

  function taTokenize(text) {
    var re = new RegExp(TA_TOKEN_SRC, 'g');
    var tokens = [];
    var masked = text.replace(re, function (m) { tokens.push(m); return '\u0001'; });
    return { masked: masked, tokens: tokens };
  }

  /** Translate a date, month, date range or plain value token. */
  function taDateToken(tok) {
    if (tok.indexOf(' to ') > -1 || tok.indexOf(' – ') > -1) {
      var parts = tok.split(/ (?:to|–) /);
      return taDateToken(parts[0]) + ' முதல் ' + taDateToken(parts[1]) + ' வரை';
    }
    var mr = /^(.*) \(to (\d{1,2}) (Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)\)$/.exec(tok);
    if (mr) return taDateToken(mr[1]) + ' (' + mr[2] + ' ' + TA_MONTHS[mr[3]] + ' வரை)';
    if (!/[A-Za-z]/.test(tok)) return tok;
    return tok
      .replace(/\b(Sun|Mon|Tue|Wed|Thu|Fri|Sat)\b/g, function (m) { return TA_DOW[m]; })
      .replace(/\b(January|February|March|April|May|June|July|August|September|October|November|December)\b/g,
        function (m) { return TA_MONTHS[m]; })
      .replace(/\b(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)\b/g,
        function (m) { return TA_MONTHS[m]; });
  }

  /** English sentence with {} markers -> Tamil sentence ({} or {0} order). */
  var TA_TPL_LIST = [
    ['{}: {}', '{}: {}'],
    ['{}: {} ({} record)', '{}: {} ({} பதிவு)'],
    ['{}: {} ({} records)', '{}: {} ({} பதிவுகள்)'],
    ['Generated {}', 'உருவாக்கப்பட்டது: {}'],
    ['Open everything recorded on {}', '{} அன்று பதிவான அனைத்தையும் திற'],
    ['Open the full report for {}', '{} முழு அறிக்கையையும் திற'],
    ['Ready to share {}', '{} பகிரத் தயார்'],
    ['{} per working day', '{} ஒரு வேலை நாளுக்கு'],
    ['{} per working day · {} records', '{} ஒரு வேலை நாளுக்கு · {} பதிவுகள்'],
    ['bought at {}/kg, sold at {}/kg → profit {} per kg; on {} kg sold = {}',
      '{0}/கி.கி விலையில் வாங்கி, {1}/கி.கி விலையில் விற்றது → ஒரு கி.கி லாபம் {2}; விற்ற {3} கி.கி = {4}'],
    ['No records in {}. Choose another month.', '{} இல் பதிவுகள் இல்லை. வேறு மாதத்தைத் தேர்ந்தெடு.'],
    ['No records for {}.', '{} இல் பதிவுகள் இல்லை.'],
    ['No records in {}', '{} இல் பதிவுகள் இல்லை'],
    ['{} compared with {}.', '{} உடன் {} ஒப்பிடப்பட்டது.'],
    ['{} has nothing to compare with - {} has no records.',
      '{} ஒப்பிட எதுவும் இல்லை - {} இல் பதிவுகள் இல்லை.'],
    ['was {}', 'முந்தையது {}'],
    ['The net is {}% higher than last month.', 'நிகரம் கடந்த மாதத்தை விட {}% அதிகம்.'],
    ['The net is {}% lower than last month.', 'நிகரம் கடந்த மாதத்தை விட {}% குறைவு.'],
    ['{}-month total {}', '{} மாத மொத்தம் {}'],
    ['{}-month total {} · best month {} {}', '{} மாத மொத்தம் {} · சிறந்த மாதம் {} {}'],
    ['No money went out in {}.', '{} இல் பணம் எதுவும் செல்லவில்லை.'],
    ['No money came in in {}.', '{} இல் பணம் எதுவும் வரவில்லை.'],
    ['{} kg', '{} கி.கி'],
    ['{} kg × {}/kg', '{} கி.கி × {}/கி.கி'],
    ['{}/kg', '{}/கி.கி'],
    ['{}/kg spread', '{}/கி.கி வேறுபாடு'],
    ['{} entry', '{} பதிவு'],
    ['{} kg husk sold', '{} கி.கி உமி விற்பனை'],
    ['{} kg husk bought', '{} கி.கி உமி வாங்கியது'],
    ['{} kg oil cake sold', '{} கி.கி புண்ணாக்கு விற்பனை'],
    ['about {}/kg', 'சுமார் {}/கி.கி'],
    ['On {} kg sold', '{} கி.கி விற்பனையில்'],
    ['Profit {} per kg · {} on {} kg sold', 'ஒரு கி.கி லாபம் {0} · {2} கி.கி விற்பனையில் {1}'],
    ['{} of {}', '{} / {}'],
    ['Share of the {} the three lines made between them - before shared expenses.',
      'மூன்று வரிகள் சேர்ந்து ஈட்டிய {} இல் பங்கு - பொதுச் செலவுகளுக்கு முன்.'],
    ['The three lines kept {}. Take away the shared expenses of {} and you get {} - the same net the Records and Sheet tabs show.',
      'மூன்று வரிகள் சேர்த்து வைத்தது {0}. பொதுச் செலவு {1} ஐக் கழித்தால் {2}. இதுவே பதிவுகள் மற்றும் அறிக்கை திரைகளின் நிகரம்.'],
    ['No husk bought or sold in {}.', '{} இல் உமி வாங்கவும் இல்லை விற்கவும் இல்லை.'],
    ['No husk bought or sold in {}', '{} இல் உமி வாங்கவும் இல்லை விற்கவும் இல்லை'],
    ['Nothing recorded in {}', '{} இல் எதுவும் பதிவாகவில்லை'],
    ['{} kg is still in the godown - {} kg bought, {} kg sold, across every record.',
      '{0} கி.கி இன்னும் குடோனில் உள்ளது - மொத்தம் {1} கி.கி வாங்கியது, {2} கி.கி விற்றது.'],
    ['{} kg more was sold than bought, so that came out of stock held from earlier periods.',
      'வாங்கியதை விட {} கி.கி அதிகம் விற்றது, அது முந்தைய கால இருப்பிலிருந்து வந்தது.'],
    ['All three lines · {}', 'மூன்று வரிகளும் · {}'],
    ['Husk detail · {}', 'உமி விவரம் · {}'],
    ['+ {} more days in the PDF', '+ PDF இல் {} நாட்கள் மேலும்'],
    ['The PDF will list {} day with totals.', 'PDF இல் மொத்தங்களுடன் {} நாள் இருக்கும்.'],
    ['The PDF will list {} days with totals.', 'PDF இல் மொத்தங்களுடன் {} நாட்கள் இருக்கும்.'],
    ['Could not build the PDF: {}', 'PDF உருவாக்க முடியவில்லை: {}'],
    ['{} records saved on this device', '{} பதிவுகள் இந்த சாதனத்தில் சேமிக்கப்பட்டன'],
    ['{} record saved on this device', '{} பதிவு இந்த சாதனத்தில் சேமிக்கப்பட்டது'],
    ['It has been {} days since your last backup, and these records live only on this phone.',
      'கடைசி காப்புப் பிரதியிலிருந்து {} நாட்கள் ஆயின, இந்த பதிவுகள் இந்த போனில் மட்டுமே உள்ளன.'],
    ['It has been {} day since your last backup, and these records live only on this phone.',
      'கடைசி காப்புப் பிரதியிலிருந்து {} நாள் ஆயின, இந்த பதிவுகள் இந்த போனில் மட்டுமே உள்ளன.'],
    ['Restored {} new record, total {}', '{} புதிய பதிவு மீட்டெடுக்கப்பட்டது, மொத்தம் {}'],
    ['Restored {} new records, total {}', '{} புதிய பதிவுகள் மீட்டெடுக்கப்பட்டன, மொத்தம் {}'],
    ['Delete ALL {} records?\n\nThis cannot be undone. Download a backup first if you are not sure.',
      'அனைத்து {} பதிவுகளையும் நீக்கவா?\n\nஇதை மீட்டெடுக்க முடியாது. உறுதியில்லை என்றால் முதலில் காப்புப் பிரதி எடுக்கவும்.']
  ];

  var TA_TPL = {};
  TA_TPL_LIST.forEach(function (p) {
    TA_TPL[taTokenize(p[0].replace(/\{\d*\}/g, '\u0001')).masked] = p[1];
  });

  function taFillTemplate(tmpl, tokens) {
    var next = 0;
    return tmpl.replace(/\{(\d*)\}/g, function (m, d) {
      var idx = d === '' ? next++ : parseInt(d, 10);
      return tokens[idx] === undefined ? m : taDateToken(tokens[idx]);
    });
  }

  function lookupTa(en) {
    if (!en) return null;
    var norm = en.replace(/\s+/g, ' ').trim();
    if (!norm) return null;
    if (Object.prototype.hasOwnProperty.call(TA_NORM, norm)) return TA_NORM[norm];
    en = norm;
    for (var i = 0; i < TA_RULES.length; i++) {
      var m = TA_RULES[i][0].exec(en);
      if (m) {
        var r = TA_RULES[i][1];
        return typeof r === 'function' ? r(m) : en.replace(TA_RULES[i][0], r);
      }
    }
    var tk = taTokenize(en);
    if (Object.prototype.hasOwnProperty.call(TA_TPL, tk.masked)) {
      return taFillTemplate(TA_TPL[tk.masked], tk.tokens);
    }
    if (tk.masked === '\u0001') return taDateToken(en);
    return null;
  }

  /** Translate a plain string. English passes straight through. */
  function T(en) {
    if (state.lang !== 'ta') return en;
    var r = lookupTa(en);
    return r === null ? en : r;
  }

  /** Translate one DOM node (text and a few attributes) and its children. */
  function translateNode(node, ta) {
    if (node.nodeType === 3) {
      if (node.__taOn) {
        node.nodeValue = node.__taEn;
        node.__taOn = false;
      }
      if (!ta) return;
      var par = node.parentNode;
      if (par && (par.nodeName === 'SCRIPT' || par.nodeName === 'STYLE')) return;
      var en = node.nodeValue;
      var m = /^(\s*)([\s\S]*?)(\s*)$/.exec(en);
      if (!m || !m[2]) return;
      var out = lookupTa(m[2]);
      if (out === null) return;
      node.__taEn = en;
      node.__taOn = true;
      node.nodeValue = m[1] + out + m[3];
      return;
    }
    if (node.nodeType !== 1) return;
    if (node.nodeName === 'SCRIPT' || node.nodeName === 'STYLE') return;

    ['placeholder', 'aria-label', 'title', 'data-label'].forEach(function (a) {
      var store = node.__taAttrs || (node.__taAttrs = {});
      if (store[a] !== undefined) {
        if (node.getAttribute(a) === store[a].ta) node.setAttribute(a, store[a].en);
        store[a] = undefined;
      }
      if (!ta || !node.hasAttribute(a)) return;
      var val = node.getAttribute(a);
      var out = Object.prototype.hasOwnProperty.call(TA_ATTR, val) ? TA_ATTR[val] : lookupTa(val);
      if (out === null || out === undefined) return;
      store[a] = { en: val, ta: out };
      node.setAttribute(a, out);
    });

    for (var c = node.firstChild; c; c = c.nextSibling) translateNode(c, ta);
  }

  function translateTree(root) {
    if (!root) return;
    translateNode(root, state.lang === 'ta');
  }

  /* ================================================================ *
   * Animated vector icons (no image files, no network)
   * ================================================================ */

  var ICONS = {
    'sale': '<svg class="ico ico-float" viewBox="0 0 24 24" aria-hidden="true"><path d="M3.5 12.5h17a8.5 8.5 0 01-17 0z" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/><path d="M8 8.5c0-2 1.6-2.6 1.6-4.5M12 8.5c0-2 1.6-2.6 1.6-4.5M16 8.5c0-2 1.6-2.6 1.6-4.5" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/><circle cx="8" cy="16" r=".9" fill="currentColor"/><circle cx="12" cy="17" r=".9" fill="currentColor"/><circle cx="16" cy="16" r=".9" fill="currentColor"/></svg>',
    'husk-sell': '<svg class="ico ico-float" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 21V9" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/><path d="M12 12c-3.5 0-5-2-5-4.5 2.8 0 5 1.5 5 4.5zM12 12c3.5 0 5-2 5-4.5-2.8 0-5 1.5-5 4.5zM12 17c-3.5 0-5-2-5-4.5 2.8 0 5 1.5 5 4.5z" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"/><path d="M19 3l2 2-2 2" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/></svg>',
    'oilcake-sell': '<svg class="ico ico-float" viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="13" r="7" fill="none" stroke="currentColor" stroke-width="1.8"/><path d="M11 13a2.6 2.6 0 100-.01M7.5 8.5c1.5 1 2.2 2.2 2.4 3.8M14.5 8.5c-1.5 1-2.2 2.2-2.4 3.8" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round"/><path d="M19 3v5m0 0l-2-2m2 2l2-2" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/></svg>',
    'husk-buy': '<svg class="ico ico-float" viewBox="0 0 24 24" aria-hidden="true"><path d="M6 9h12l1.5 11h-15L6 9z" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/><path d="M9 9V7a3 3 0 016 0v2" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/><path d="M12 12.5v5m0 0l-2-2m2 2l2-2" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg>',
    'expense': '<svg class="ico ico-spark" viewBox="0 0 24 24" aria-hidden="true"><path d="M13 2L5 13.5h6L10 22l9-12.5h-6L13 2z" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/></svg>',
    'ledger': '<svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><rect x="4" y="3" width="16" height="18" rx="2.5" fill="none" stroke="currentColor" stroke-width="1.8"/><path d="M8 8h8M8 12h8M8 16h5" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" class="ico-draw"/></svg>',
    'stats': '<svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><path d="M5 20v-7M10 20V6M15 20v-10M20 20V9" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" class="ico-bars"/></svg>',
    'statement': '<svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><path d="M7 3h7l4 4v14H7z" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/><path d="M14 3v4h4M10 12h5M10 16h5" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/></svg>',
    'lines': '<svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><path d="M3 17l5-6 4 3 5-7 4 4" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" class="ico-draw"/><path d="M3 21h18" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/></svg>',
    'export': '<svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 15V3m0 0l-4 4m4-4l4 4" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" class="ico-float"/><path d="M4 14v5a2 2 0 002 2h12a2 2 0 002-2v-5" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg>',
    'search': '<svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="6.5" fill="none" stroke="currentColor" stroke-width="1.9"/><path d="M16 16l4.5 4.5" stroke="currentColor" stroke-width="1.9" stroke-linecap="round"/></svg>',
    'parent': '<svg class="ico ico-pulse" viewBox="0 0 24 24" aria-hidden="true"><path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/><circle cx="12" cy="12" r="3" fill="currentColor"/></svg>'
  };

  function iconKeyOf(key) {
    if (!key) return '';
    if (key === 'rice') return 'sale';
    if (key === 'husk') return 'husk-sell';
    if (key === 'cake') return 'oilcake-sell';
    if (key.indexOf('expense:') === 0) return 'expense';
    return key;
  }

  function iconSvg(key) {
    return ICONS[iconKeyOf(key)] || '';
  }

  /* ================================================================ *
   * Language + Parents Mode switches
   * ================================================================ */

  function paintLangButtons() {
    Array.prototype.forEach.call(document.querySelectorAll('#lang-picker .seg-btn'), function (b) {
      var on = b.getAttribute('data-lang') === state.lang;
      b.classList.toggle('is-active', on);
      b.setAttribute('aria-pressed', on ? 'true' : 'false');
    });
  }

  function applyLanguage() {
    var ta = state.lang === 'ta';
    document.documentElement.setAttribute('lang', ta ? 'ta' : 'en');
    document.body.classList.toggle('lang-ta', ta);
    document.title = ta ? 'Madhina Rice Mill - Daily Record' : 'Madhina Rice Mill — Daily Record';
    var lbl = $('#btn-lang-label');
    if (lbl) lbl.textContent = ta ? '\u0BA4\u0BAE\u0BBF\u0BB4\u0BCD' : 'EN';
    paintLangButtons();
    translateTree(document.body);
    applyParentsMode();
  }

  function setLanguage(lang) {
    state.lang = lang === 'ta' ? 'ta' : 'en';
    writePref(KEY_LANG, state.lang);
    applyLanguage();
  }

  function pinCode() { return readPref(KEY_PIN) || ''; }

  function applyParentsMode() {
    var on = !!state.parentMode;
    document.body.classList.toggle('parent-mode', on);
    var banner = $('#parents-banner');
    if (banner) banner.hidden = !on;
    var bt = $('#parents-banner-text');
    if (bt) bt.textContent = T('Parents Mode \u00B7 View only');
    var exitBtn = $('#btn-parent-exit');
    if (exitBtn) exitBtn.textContent = T('Exit');
    ['#btn-settings', '#btn-export'].forEach(function (sel) {
      var n = $(sel);
      if (n) n.hidden = on;
    });
    var pBtn = $('#btn-parent');
    if (pBtn) pBtn.classList.toggle('is-on', on);
    var pinInput = $('#parent-pin-input');
    if (pinInput && document.activeElement !== pinInput) pinInput.value = pinCode();
    paintLangButtons();
  }

  function setParentsMode(on, silent) {
    state.parentMode = !!on;
    writePref(KEY_PARENT, state.parentMode ? '1' : '0');
    applyParentsMode();
    if (!silent) {
      toast(state.parentMode
        ? 'Parents Mode on - view only'
        : 'Parents Mode closed');
    }
  }

  function enterParentsMode() {
    // a PIN typed but not yet saved is saved on entering, so Parents Mode
    // cannot be left open by a stray tap on the banner
    var pinInput = $('#parent-pin-input');
    if (pinInput) {
      var typed = (pinInput.value || '').replace(/\D/g, '');
      if (typed && typed !== pinCode() && typed.length >= 4 && typed.length <= 6) {
        writePref(KEY_PIN, typed);
      }
    }
    closeSettings();
    setParentsMode(true, true);
    showScreen('ledger');
    refresh();
    toast('Parents Mode on - view only');
  }

  function requestExitParentsMode() {
    var pin = pinCode();
    if (pin) {
      $('#pin-input').value = '';
      $('#pin-error').textContent = '';
      openSheet('#pin-modal');
      setTimeout(function () {
        var i = $('#pin-input');
        if (i && i.focus) i.focus();
      }, 120);
      return;
    }
    setParentsMode(false);
    refresh();
  }

  function closePinModal() {
    closeSheet('#pin-modal');
  }

  function submitPin(evt) {
    evt.preventDefault();
    if ($('#pin-input').value === pinCode()) {
      closePinModal();
      setParentsMode(false);
      refresh();
    } else {
      $('#pin-error').textContent = T('Wrong PIN. Try again.');
      $('#pin-input').value = '';
    }
  }

  function savePin() {
    var input = $('#parent-pin-input');
    var val = (input.value || '').replace(/\D/g, '');
    if (val && (val.length < 4 || val.length > 6)) {
      toast('PIN must be 4 to 6 digits', true);
      return;
    }
    writePref(KEY_PIN, val);
    input.value = val;
    toast(val ? 'Exit PIN saved' : 'Exit PIN removed');
  }

  function viewOnlyToast() {
    toast('View only in Parents Mode', true);
  }

  /* ================================================================ *
   * Storage
   * ================================================================ */

  function loadEntries() {
    if (!storageAvailable) return [];
    try {
      var raw = window.localStorage.getItem(STORAGE_KEY);
      if (!raw) return [];
      var parsed = JSON.parse(raw);
      return sanitizeEntries(parsed && parsed.entries);
    } catch (e) {
      // Corrupt data must never white-screen the app.
      console.error('Could not read saved records', e);
      return [];
    }
  }

  /**
   * Defensive: a restored backup could contain anything. Drop records that
   * do not have a real date, a known type and a non-negative integer amount,
   * so one bad row cannot corrupt the P&L.
   */
  function sanitizeEntries(list) {
    if (!Array.isArray(list)) return [];
    var out = [];
    for (var i = 0; i < list.length; i++) {
      var e = list[i];
      if (!e || typeof e !== 'object') continue;
      if (!C.CATEGORY[e.type]) continue;
      if (!C.isValidIso(e.date)) continue;

      var paise = typeof e.paise === 'number' && isFinite(e.paise)
        ? Math.round(e.paise)
        : C.parseAmountToPaise(e.paise);
      if (paise === null || paise === undefined || paise < 0) continue;

      var item = {
        id: typeof e.id === 'string' && e.id ? e.id : makeId(),
        date: e.date,
        type: e.type,
        paise: paise,
        createdAt: typeof e.createdAt === 'number' && isFinite(e.createdAt)
          ? e.createdAt
          : Date.now()
      };

      if (e.type === 'expense') {
        // standard chip name OR a custom name the user typed
        var label = C.sanitizeExpenseLabel(e.expenseType);
        item.expenseType = label || C.CUSTOM_EXPENSE_TYPE;
      }

      // quantity/rate survive a reload or a restored backup
      if (C.measureFor(e.type)) {
        var qty = typeof e.qtyKg === 'number' ? e.qtyKg : C.parseQuantity(e.qtyKg);
        if (qty !== null && qty !== undefined && isFinite(qty) && qty > 0) {
          item.qtyKg = Math.round(qty * 1000) / 1000;
        }
        var rate = typeof e.ratePaise === 'number'
          ? e.ratePaise
          : C.parseRatePaise(e.ratePaise);
        if (rate !== null && rate !== undefined && isFinite(rate) && rate > 0) {
          item.ratePaise = Math.round(rate);
        }
      }

      if (typeof e.note === 'string' && e.note.trim()) {
        item.note = e.note.trim().slice(0, 120);
      }

      out.push(item);
    }
    return out;
  }

  function saveEntries() {
    if (!storageAvailable) {
      state.storageOk = false;
      return false;
    }
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify({
        version: APP_VERSION,
        savedAt: new Date().toISOString(),
        entries: state.entries
      }));
      state.storageOk = true;
      return true;
    } catch (e) {
      // Quota exceeded or blocked - warn loudly, do not lose the session.
      state.storageOk = false;
      console.error('Could not save records', e);
      toast('Could not save - device storage is full', true);
      return false;
    }
  }

  function makeId() {
    return 'e' + Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
  }

  /* ================================================================ *
   * Small DOM helpers
   * ================================================================ */

  function $(sel, root) { return (root || document).querySelector(sel); }
  function $$(sel, root) {
    return Array.prototype.slice.call((root || document).querySelectorAll(sel));
  }

  function el(tag, className, text) {
    var node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined && text !== null) node.textContent = String(text);
    return node;
  }

  function formatMoney(paise, opts) { return C.formatPaise(paise, opts); }

  var MONTH_NAMES = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun',
                     'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  var DAY_NAMES = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

  /** '2026-12-01' -> 'Mon, 1 Dec 2026' (no timezone shift: parsed as UTC) */
  function prettyDate(iso) {
    if (!C.isValidIso(iso)) return iso;
    var d = new Date(iso + 'T00:00:00Z');
    return DAY_NAMES[d.getUTCDay()] + ', ' + d.getUTCDate() + ' ' +
      MONTH_NAMES[d.getUTCMonth()] + ' ' + d.getUTCFullYear();
  }

  /** '2026-12-01' -> '1 Dec' */
  function shortDate(iso) {
    if (!C.isValidIso(iso)) return iso;
    var d = new Date(iso + 'T00:00:00Z');
    return d.getUTCDate() + ' ' + MONTH_NAMES[d.getUTCMonth()];
  }

  function relativeDayLabel(iso) {
    var today = C.todayIso();
    if (iso === today) return 'Today';
    if (iso === C.addDaysIso(today, -1)) return 'Yesterday';
    return null;
  }

  /* ================================================================ *
   * Toast
   * ================================================================ */

  var toastTimer = null;

  /**
   * A short message at the bottom of the screen. `action` is optional:
   * { label, onClick, duration } adds a button - the way an accidental
   * delete gets an Undo instead of a scary confirm dialog.
   */
  function toast(message, isError, action) {
    var node = $('#toast');
    if (!node) return;
    node.textContent = T(message);
    node.classList.toggle('is-error', !!isError);

    // a previous action button must not linger into the next toast
    var stale = node.querySelector('.toast-action');
    if (stale) node.removeChild(stale);

    if (action && action.label) {
      var btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'toast-action';
      btn.textContent = T(action.label);
      btn.addEventListener('click', function () {
        hideToast();
        if (action.onClick) action.onClick();
      });
      node.appendChild(btn);
    }

    node.hidden = false;
    // Next frame so the transition runs. Guarded: some environments
    // (older webviews, test runners) do not define requestAnimationFrame,
    // and a missing animation must never throw away a toast - or the save
    // that triggered it.
    var reveal = function () { node.classList.add('is-visible'); };
    if (typeof requestAnimationFrame === 'function') {
      requestAnimationFrame(reveal);
    } else {
      setTimeout(reveal, 16);
    }

    if (toastTimer) clearTimeout(toastTimer);
    var life = action ? (action.duration || 6000) : (isError ? 3600 : 2200);
    toastTimer = setTimeout(hideToast, life);
  }

  function hideToast() {
    var node = $('#toast');
    if (!node) return;
    node.classList.remove('is-visible');
    setTimeout(function () {
      if (!node.classList.contains('is-visible')) node.hidden = true;
    }, 260);
  }

  /* ================================================================ *
   * Ripple effect for buttons
   * ================================================================ */

  function attachRipple(evt) {
    var btn = evt.currentTarget;
    if (!btn || btn.disabled) return;

    var rect = btn.getBoundingClientRect();
    var size = Math.max(rect.width, rect.height);
    var x = (evt.clientX || rect.left + rect.width / 2) - rect.left;
    var y = (evt.clientY || rect.top + rect.height / 2) - rect.top;

    var ripple = el('span', 'ripple');
    ripple.style.width = ripple.style.height = size + 'px';
    ripple.style.left = (x - size / 2) + 'px';
    ripple.style.top = (y - size / 2) + 'px';
    btn.appendChild(ripple);

    setTimeout(function () {
      if (ripple.parentNode) ripple.parentNode.removeChild(ripple);
    }, 620);
  }

  function addRippleTo(node) {
    node.addEventListener('pointerdown', attachRipple);
  }

  /* ================================================================ *
   * Current report range
   * ================================================================ */

  function currentRange() {
    if (state.customFrom && state.customTo) {
      return { from: state.customFrom, to: state.customTo };
    }
    var preset = C.presetRange(state.rangeKey, C.todayIso());
    if (preset) return preset;
    // "All": derive from the data, falling back to today so it is never null.
    var bounds = C.boundsOf(state.entries);
    return bounds || { from: C.todayIso(), to: C.todayIso() };
  }

  function rangeEntries() {
    var r = currentRange();
    return C.filterByRange(state.entries, r.from, r.to);
  }

  /* ================================================================ *
   * Render: today card
   * ================================================================ */

  function renderToday() {
    var today = C.todayIso();
    var entries = state.entries.filter(function (e) { return e.date === today; });
    var pnl = C.computePnl(entries);

    var hero = $('#today-net-hero');
    var valueNode = $('#today-net');

    var hasEntries = entries.length > 0;
    valueNode.textContent = hasEntries ? formatMoney(pnl.net) : '\u2014';

    hero.classList.toggle('is-loss', hasEntries && pnl.net < 0);
    hero.classList.toggle('is-zero', !hasEntries || pnl.net === 0);

    $('#today-date').textContent = prettyDate(today);
    $('#today-revenue').textContent = formatMoney(pnl.revenue.total);
    $('#today-costs').textContent = formatMoney(pnl.costs.total);
    $('#today-count').textContent = String(entries.length);

    // The record list always shows everything, so the button only needs to
    // exist when today is empty but other days have data - it scrolls to the
    // full history rather than changing the report period.
    var showAll = $('#btn-show-all');
    if (showAll) {
      var otherDays = state.entries.filter(function (e) { return e.date !== today; });
      showAll.hidden = !(!hasEntries && otherDays.length > 0);
    }

    var sub = $('#today-net-sub');
    if (!hasEntries) {
      var elsewhere = state.entries.filter(function (e) { return e.date !== today; });
      if (elsewhere.length) {
        sub.textContent = elsewhere.length + (elsewhere.length === 1
          ? ' record on another day — see below'
          : ' records on other days — see below');
      } else {
        sub.textContent = 'No records yet today';
      }
    } else if (pnl.net > 0) {
      sub.textContent = 'Profit today';
    } else if (pnl.net < 0) {
      sub.textContent = 'Loss today';
    } else {
      sub.textContent = 'Break even today';
    }
  }

  /* ================================================================ *
   * Render: quick add grid
   * ================================================================ */

  function renderQuickGrid() {
    var grid = $('#quick-grid');
    grid.textContent = '';

    C.CATEGORY_ORDER.forEach(function (key) {
      var cat = C.CATEGORY[key];
      var isRevenue = cat.kind === 'revenue';

      var btn = el('button', 'quick-btn ' + (isRevenue ? 'is-revenue' : 'is-cost') +
        (key === 'expense' ? ' span-2' : ''));
      btn.type = 'button';
      btn.setAttribute('data-type', key);

      var icon = el('span', 'quick-icon');
      icon.innerHTML = iconSvg(key) || cat.icon;
      icon.setAttribute('aria-hidden', 'true');

      var labelWrap = el('span');
      labelWrap.appendChild(el('span', 'quick-label', cat.short));
      labelWrap.appendChild(el('span', 'quick-kind', isRevenue ? 'Money in' : 'Money out'));

      btn.appendChild(icon);
      btn.appendChild(labelWrap);

      btn.addEventListener('click', function () { openModal(key); });
      addRippleTo(btn);
      grid.appendChild(btn);
    });
  }

  /* ================================================================ *
   * Render: P&L report
   * ================================================================ */

  function renderReport() {
    var r = currentRange();
    var entries = C.filterByRange(state.entries, r.from, r.to);
    var pnl = C.computePnl(entries);

    // sync the date inputs to the active range
    var fromInput = $('#range-from');
    var toInput = $('#range-to');
    if (document.activeElement !== fromInput) fromInput.value = r.from;
    if (document.activeElement !== toInput) toInput.value = r.to;

    // tabs
    $$('.range-tab').forEach(function (tab) {
      var active = !state.customFrom && tab.getAttribute('data-range') === state.rangeKey;
      tab.classList.toggle('is-active', active);
      tab.setAttribute('aria-selected', active ? 'true' : 'false');
    });

    // headline
    var headline = $('#pnl-headline');
    $('#report-net').textContent = formatMoney(pnl.net);
    headline.classList.toggle('is-loss', pnl.net < 0);

    if (pnl.count === 0) {
      $('#report-margin').textContent = 'No records in this period';
    } else if (pnl.margin === null) {
      $('#report-margin').textContent = '';
    } else {
      $('#report-margin').textContent =
        (pnl.net >= 0 ? 'Profit margin ' : 'Loss margin ') +
        Math.abs(pnl.margin).toFixed(1) + '% of revenue';
    }

    $('#report-count').textContent = pnl.count + (pnl.count === 1 ? ' record' : ' records');

    // revenue breakdown
    var revList = $('#breakdown-revenue');
    revList.textContent = '';
    addBreakdownRow(revList, 'Rice mill sales', pnl.revenue.sale, true);
    addBreakdownRow(revList, 'Husk sold', pnl.revenue.huskSell, true);
    addBreakdownRow(revList, 'Oil cake sold', pnl.revenue.oilcakeSell, true);
    $('#report-revenue').textContent = formatMoney(pnl.revenue.total);

    // cost breakdown (husk buy, then expenses by type)
    var costList = $('#breakdown-costs');
    costList.textContent = '';
    addBreakdownRow(costList, 'Husk bought', pnl.costs.huskBuy, true);
    addBreakdownRow(costList, 'Expenses', pnl.costs.expense, true);

    var byType = pnl.costs.byExpenseType;
    var detailed = C.EXPENSE_TYPES.filter(function (t) {
      return byType[t] && byType[t] > 0;
    });
    // custom expense names belong in the breakdown too
    Object.keys(byType).forEach(function (name) {
      if (C.EXPENSE_TYPES.indexOf(name) > -1) return;
      if (!byType[name] || byType[name] <= 0) return;
      detailed.push(name);
    });
    if (detailed.length) {
      var sub = el('ul', 'breakdown');
      sub.style.marginTop = '2px';
      sub.style.paddingLeft = '10px';
      sub.style.borderLeft = '2px solid var(--line)';
      detailed.forEach(function (t) {
        addBreakdownRow(sub, t, byType[t], false);
      });
      var li = el('li');
      li.style.border = '0';
      li.style.padding = '0';
      li.appendChild(sub);
      costList.appendChild(li);
    }

    $('#report-costs').textContent = formatMoney(pnl.costs.total);

    renderChart(entries, r);
  }

  function addBreakdownRow(list, name, paise, showZero) {
    if (!showZero && !paise) return;
    var li = el('li');
    if (!paise) li.className = 'is-empty';

    var nameNode = el('span', 'bd-name', name);
    var valueNode = el('span', 'bd-value', formatMoney(paise));

    li.appendChild(nameNode);
    li.appendChild(valueNode);
    list.appendChild(li);
  }

  /* ================================================================ *
   * Render: daily bar chart (pure CSS bars, no library)
   * ================================================================ */

  function renderChart(entries, range) {
    var chart = $('#chart');
    var empty = $('#chart-empty');
    chart.textContent = '';

    var series = C.dailySeries(entries, range.from, range.to, 31);

    if (!series.length || entries.length === 0) {
      chart.appendChild(empty || el('p', 'empty-note', 'No entries in this period yet.'));
      return;
    }

    var peak = 0;
    series.forEach(function (d) {
      var mag = Math.abs(d.net);
      if (mag > peak) peak = mag;
    });
    if (peak === 0) peak = 1;

    var today = C.todayIso();
    var hasLoss = series.some(function (d) { return d.net < 0; });

    series.forEach(function (d) {
      var wrap = el('div', 'bar-wrap' + (d.date === today ? ' is-today' : ''));
      wrap.title = prettyDate(d.date) + ': ' + formatMoney(d.net, { showPlus: true }) +
        ' (' + d.count + (d.count === 1 ? ' record' : ' records') + ')';

      var track = el('div', 'bar-track');

      // When the period contains a loss day, split the track around a midline
      // so losses hang below zero instead of being invisible.
      var heightPct = Math.max(3, Math.round((Math.abs(d.net) / peak) * 100));

      if (!hasLoss) {
        var bar = el('div', 'bar');
        bar.style.height = heightPct + '%';
        track.appendChild(bar);
      } else {
        track.style.flexDirection = 'column';
        track.style.justifyContent = 'center';
        track.style.alignItems = 'stretch';

        var top = el('div');
        top.style.height = '50%';
        top.style.display = 'flex';
        top.style.alignItems = 'flex-end';

        var bottom = el('div');
        bottom.style.height = '50%';
        bottom.style.display = 'flex';
        bottom.style.alignItems = 'flex-start';

        var halfPct = Math.max(4, Math.round(heightPct / 2));

        if (d.net >= 0) {
          var up = el('div', 'bar');
          up.style.height = halfPct + '%';
          up.style.width = '100%';
          top.appendChild(up);
        } else {
          var down = el('div', 'bar is-loss');
          down.style.height = halfPct + '%';
          down.style.width = '100%';
          bottom.appendChild(down);
        }

        track.appendChild(top);
        track.appendChild(bottom);
      }

      wrap.appendChild(track);
      wrap.appendChild(el('span', 'bar-day', shortDate(d.date).split(' ')[0]));
      chart.appendChild(wrap);
    });

    // scroll the newest bars into view
    chart.scrollLeft = chart.scrollWidth;
  }

  /* ================================================================ *
   * Render: monthly statement (screen view + printed document)
   * ================================================================ */

  /** Pick the initial month: the newest month with data, else this month. */
  function initialMonthKey() {
    // same list the Records tab uses, so the Sheet can never be stuck on a
    // month you cannot navigate to
    var months = C.monthKeysUpTo(state.entries, C.todayIso());
    return months.length ? months[0] : C.monthKeyOf(C.todayIso());
  }

  function shiftStatementMonth(delta) {
    state.statementMonth = C.shiftMonthKey(state.statementMonth, delta);
    renderStatement();
  }

  function renderStatement() {
    var key = state.statementMonth || initialMonthKey();
    state.statementMonth = key;

    var report = C.monthlyReport(state.entries, key);

    $('#statement-month').textContent = report.label;
    $('#doc-month').textContent = report.label;
    $('#doc-range').textContent = prettyDate(report.from) + ' \u2013 ' + prettyDate(report.to);

    renderMonthSelect(key);
    renderReportStrip(report);
    renderStatementSummary(report);
    renderStatementCalc(report);
    renderStatementTable(report);
    renderStatementBreakdown(report);

    var gen = $('#doc-generated');
    if (gen) gen.textContent = 'Generated ' + prettyDate(C.todayIso());
    applyLanguage();
  }

  /**
   * The profit and loss calculation itself: money in, money out, the net
   * they leave, and - when husk moved - what each kilo earned. This is the
   * block that shows how the profit was arrived at, not just what it is.
   */
  function renderStatementCalc(report) {
    var box = $('#doc-calc');
    if (!box) return;
    box.textContent = '';

    if (report.isEmpty) return;

    var p = report.pnl;

    var head = el('div', 'doc-calc-head');
    head.appendChild(el('span', 'doc-calc-title', 'Profit & Loss calculation'));
    if (typeof p.margin === 'number') {
      head.appendChild(el('span', 'doc-calc-margin',
        'Margin ' + p.margin.toFixed(1) + '%'));
    }
    box.appendChild(head);

    var rows = el('div', 'doc-calc-rows');
    [
      ['Money in (revenue)', formatMoney(p.revenue.total), 'is-in', ''],
      ['Money out (costs)', formatMoney(p.costs.total), 'is-out', '\u2212'],
      ['Net profit', formatMoney(p.net, { showPlus: true }),
        p.net < 0 ? 'is-out' : 'is-in', '=']
    ].forEach(function (r) {
      var row = el('div', 'doc-calc-row ' + r[2]);
      row.appendChild(el('span', 'doc-calc-op', r[3]));
      row.appendChild(el('span', 'doc-calc-label', r[0]));
      row.appendChild(el('span', 'doc-calc-value', r[1]));
      rows.appendChild(row);
    });
    box.appendChild(rows);

    var bits = [];
    if (report.daysWorked) {
      bits.push(formatMoney(report.avgNetPerWorkedDay, { showPlus: true }) +
        ' per working day');
    }
    if (p.count) bits.push(p.count + (p.count === 1 ? ' record' : ' records'));
    if (bits.length) {
      box.appendChild(el('p', 'doc-calc-note', bits.join(' \u00B7 ')));
    }

    // the husk trade's own profit, in the same units the trade runs on
    var husk = C.huskDetail(state.entries, report.from, report.to);
    if (!husk.isEmpty && husk.profitPerKgPaise !== null && husk.sell.qtyKg) {
      var hk = el('div', 'doc-calc-husk');
      hk.appendChild(el('span', 'doc-calc-husk-label', 'Husk trade'));
      hk.appendChild(el('span', 'doc-calc-husk-value',
        'bought at ' + C.formatRate(husk.buy.avgRatePaise) + '/kg, sold at ' +
        C.formatRate(husk.sell.avgRatePaise) + '/kg \u2192 profit ' +
        C.formatRate(husk.profitPerKgPaise) + ' per kg; on ' +
        C.formatQuantity(husk.sell.qtyKg) + ' kg sold = ' +
        formatMoney(husk.profitOnSoldPaise)));
      box.appendChild(hk);
    }
  }

  function renderMonthSelect(currentKey) {
    var select = $('#month-select');
    if (!select) return;

    // same list the Records tab uses, so the Sheet can never be stuck on a
    // month you cannot navigate to
    var months = C.monthKeysUpTo(state.entries, C.todayIso());
    // Always include the month being viewed, even if it is empty.
    if (months.indexOf(currentKey) === -1) months.push(currentKey);
    months.sort().reverse();

    select.textContent = '';
    months.forEach(function (key) {
      var opt = el('option', null, C.monthLabelLong(key));
      opt.value = key;
      if (key === currentKey) opt.selected = true;
      select.appendChild(opt);
    });
  }

  /**
   * Live controls and figures for the statement month: days worked, best day,
   * and buttons that jump to the same figures as a PDF or on the Stats screen.
   * This is what makes the report screen operable rather than a printed page
   * shown on a phone.
   */
  function renderReportStrip(report) {
    var host = $('#report-strip');
    if (!host) return;
    host.textContent = '';

    if (report.isEmpty) {
      host.appendChild(el('p', 'empty-note',
        'No records in ' + report.label + '. Choose another month.'));
      return;
    }

    var p = report.pnl;

    var figures = el('div', 'report-figures');
    [
      ['Money in', formatMoney(p.revenue.total), 'is-in'],
      ['Money out', formatMoney(p.costs.total), 'is-out'],
      ['Net', formatMoney(p.net, { showPlus: true }), p.net < 0 ? 'is-out' : 'is-in'],
      ['Days worked', String(report.daysWorked), ''],
      ['Average / day', formatMoney(report.avgNetPerWorkedDay, { showPlus: true }),
        report.avgNetPerWorkedDay < 0 ? 'is-out' : 'is-in']
    ].forEach(function (f) {
      var box = el('div', 'report-figure ' + f[2]);
      box.appendChild(el('span', 'report-figure-label', f[0]));
      box.appendChild(el('span', 'report-figure-value', f[1]));
      figures.appendChild(box);
    });
    host.appendChild(figures);

    if (report.bestDay) {
      var best = el('button', 'report-best');
      best.type = 'button';
      best.appendChild(el('span', 'report-best-label', 'Best day'));
      best.appendChild(el('span', 'report-best-date',
        C.reportDateLabel(report.bestDay.date)));
      best.appendChild(el('span', 'report-best-net',
        formatMoney(report.bestDay.net, { showPlus: true })));
      best.addEventListener('click', function () {
        openStatementDay(report.bestDay.date);
      });
      host.appendChild(best);
    }

    var actions = el('div', 'report-actions');
    [
      ['Open in Stats', function () { showScreen('stats'); }],
      ['Share this month', function () { shareStatementMonth(); }],
      ['CSV', exportMonthCsv]
    ].forEach(function (a) {
      var b = el('button', 'btn btn-ghost btn-small', a[0]);
      b.type = 'button';
      b.addEventListener('click', a[1]);
      actions.appendChild(b);
    });
    host.appendChild(actions);
  }

  /** Send the statement's month to the Share screen, ready to build. */
  function shareStatementMonth() {
    var key = state.statementMonth || C.monthKeyOf(C.todayIso());
    var bounds = C.monthKeyBounds(key);
    state.exportFrom = bounds.from;
    state.exportTo = bounds.to;
    state.exportPreset = null;
    showScreen('export');
    var ef = $('#export-from');
    var et = $('#export-to');
    if (ef) ef.value = bounds.from;
    if (et) et.value = bounds.to;
    renderExport();
  }

  function renderStatementSummary(report) {
    var box = $('#doc-summary');
    box.textContent = '';

    var p = report.pnl;

    function cell(label, value, className) {
      var node = el('div', 'sum-cell' + (className ? ' ' + className : ''));
      node.appendChild(el('span', 'sum-label', label));
      node.appendChild(el('span', 'sum-value', value));
      return node;
    }

    box.appendChild(cell('Revenue', formatMoney(p.revenue.total), 'is-in'));
    box.appendChild(cell('Costs', formatMoney(p.costs.total), 'is-out'));
    box.appendChild(cell('Net P&L', formatMoney(p.net),
      'is-highlight' + (p.net < 0 ? ' is-loss' : '')));

    box.appendChild(cell('Days worked', String(report.daysWorked)));
    box.appendChild(cell('Average per day', formatMoney(report.avgNetPerWorkedDay)));
    box.appendChild(cell('Records', String(p.count)));

    // quantities, when any were recorded this month
    var t = report.totals;
    if (t.huskSellQty) box.appendChild(cell('Husk sold', C.formatQuantity(t.huskSellQty) + ' kg'));
    if (t.huskBuyQty) box.appendChild(cell('Husk bought', C.formatQuantity(t.huskBuyQty) + ' kg'));
    if (t.oilcakeSellQty) box.appendChild(cell('Oil cake sold', C.formatQuantity(t.oilcakeSellQty) + ' kg'));
  }

  /**
   * Build one <td> carrying a short label for the mobile card layout.
   * opts.dashWhenZero marks the cell so it can be hidden on a phone, where
   * a row of "–" placeholders is just noise. Totals cells pass nothing, so a
   * zero total still prints as 0.00 the way an accountant expects.
   */
  function numCell(label, paise, opts) {
    opts = opts || {};
    var zero = paise === 0;
    var cls = 'num' + (opts.dashWhenZero && zero ? ' is-none' : '');
    var td = el('td', cls,
      zero && opts.dashWhenZero ? '\u2013' : formatMoney(paise, { withSymbol: false }));

    // append the quantity when there is one, e.g. "15,625.00 · 1,250 kg"
    if (opts.qtyKg) {
      td.appendChild(el('span', 'qty-tag', C.formatQuantity(opts.qtyKg) + ' kg'));
    }

    td.setAttribute('data-label', label);
    return td;
  }

  function renderStatementTable(report) {
    var body = $('#doc-days');
    var foot = $('#doc-totals');
    body.textContent = '';
    foot.textContent = '';

    // Column order puts NET first among the numbers: on a narrow phone it is
    // the one figure that must never be pushed out of view.
    var COLS = 7;

    if (report.isEmpty) {
      var tr = el('tr');
      var td = el('td', 'doc-empty', 'No records for ' + report.label + '.');
      td.colSpan = COLS;
      tr.appendChild(td);
      body.appendChild(tr);
    } else {
      report.days.forEach(function (day) {
        var row = el('tr', 'doc-row-action');
        row.tabIndex = 0;
        row.setAttribute('role', 'button');
        row.setAttribute('title',
          'Open everything recorded on ' + C.reportDateLabel(day.date));
        row.addEventListener('click', function () { openStatementDay(day.date); });
        row.addEventListener('keydown', function (evt) {
          if (evt.key === 'Enter' || evt.key === ' ') {
            evt.preventDefault();
            openStatementDay(day.date);
          }
        });
        if (day.net === 0) row.className = 'is-quiet doc-row-action';

        var dateCell = el('td', 'col-date', shortDate(day.date));
        dateCell.setAttribute('data-label', 'Date');
        row.appendChild(dateCell);

        var netCell = el('td', 'num col-net' + (day.net < 0 ? ' is-loss' : ''),
          formatMoney(day.net));
        netCell.setAttribute('data-label', 'Net');
        row.appendChild(netCell);

        var dash = { dashWhenZero: true };
        row.appendChild(numCell('Sales', day.sale, dash));
        row.appendChild(numCell('Husk sold', day.huskSell,
          { dashWhenZero: true, qtyKg: day.huskSellQty }));
        row.appendChild(numCell('Oil cake', day.oilcakeSell,
          { dashWhenZero: true, qtyKg: day.oilcakeSellQty }));
        row.appendChild(numCell('Husk bought', day.huskBuy,
          { dashWhenZero: true, qtyKg: day.huskBuyQty }));
        row.appendChild(numCell('Expenses', day.expense, dash));

        body.appendChild(row);
      });
    }

    // Totals row
    var p = report.pnl;
    var ttr = el('tr', 'row-total');

    var totalLabel = el('td', 'col-date', 'TOTAL');
    totalLabel.setAttribute('data-label', '');
    ttr.appendChild(totalLabel);

    var totalNet = el('td', 'num col-net' + (p.net < 0 ? ' net-negative' : ''),
      formatMoney(p.net));
    totalNet.setAttribute('data-label', 'Net');
    ttr.appendChild(totalNet);

    ttr.appendChild(numCell('Sales', p.revenue.sale));
    ttr.appendChild(numCell('Husk sold', p.revenue.huskSell, { qtyKg: report.totals.huskSellQty }));
    ttr.appendChild(numCell('Oil cake', p.revenue.oilcakeSell, { qtyKg: report.totals.oilcakeSellQty }));
    ttr.appendChild(numCell('Husk bought', p.costs.huskBuy, { qtyKg: report.totals.huskBuyQty }));
    ttr.appendChild(numCell('Expenses', p.costs.expense));

    foot.appendChild(ttr);
  }

  function renderStatementBreakdown(report) {
    var box = $('#doc-breakdown');
    box.textContent = '';

    var byType = report.pnl.costs.byExpenseType;

    // Standard kinds first, in their fixed order, then any custom names the
    // user typed - those must never be dropped from the printed statement.
    var present = C.EXPENSE_TYPES.filter(function (t) {
      return byType[t] && byType[t] > 0;
    });
    Object.keys(byType).forEach(function (name) {
      if (C.EXPENSE_TYPES.indexOf(name) > -1) return;
      if (!byType[name] || byType[name] <= 0) return;
      present.push(name);
    });
    if (!present.length) return;

    box.appendChild(el('h4', null, 'Expenses by kind'));
    var list = el('ul');
    present.forEach(function (t) {
      var li = el('li');
      li.appendChild(el('span', null, t));
      li.appendChild(el('b', null, formatMoney(byType[t])));
      list.appendChild(li);
    });
    box.appendChild(list);
  }

  function exportMonthCsv() {
    var key = state.statementMonth || initialMonthKey();
    var report = C.monthlyReport(state.entries, key);
    if (report.isEmpty) {
      toast('No records in ' + report.label, true);
      return;
    }
    download('madhina-rice-mill_statement_' + key + '.csv',
      '\uFEFF' + C.monthlyReportCsv(report), 'text/csv;charset=utf-8');
    toast('Statement downloaded');
  }

  function printStatement() {
    // Render first so what prints is always what is on screen.
    renderStatement();
    window.print();
  }

  /* ================================================================ *
   * Render: entry list
   * ================================================================ */

  /* ================================================================ *
   * Render: the monthly ledger (screen 1)
   *
   * One block per day, newest day first, with that day's own totals - the
   * shape people already know from money apps. The ledger is scoped to a
   * MONTH the user picks, and the month switcher always covers every month
   * that has data plus the current one, so no record can be out of reach.
   * ================================================================ */

  function renderLedger() {
    renderLedgerInner();
    applyLanguage();
  }

  function renderLedgerInner() {
    var host = $('#entry-months');
    host.textContent = '';

    var all = state.entries;
    // newest first, always - two entries saved in the same millisecond used
    // to come out in insertion order, which showed the older one on top
    var matches = C.sortNewestFirst(filterEntries(all, state.search, state.filter));

    // headline counts - the whole point is that the user can SEE the total
    $('#ledger-count').textContent =
      all.length + (all.length === 1 ? ' record' : ' records') + ' in total';

    var narrowed = matches.length !== all.length;
    $('#ledger-sum').textContent = narrowed
      ? matches.length + ' shown'
      : '';

    if (!all.length) {
      $('#ledger-sub').textContent = 'Nothing recorded yet.';
      host.appendChild(el('p', 'list-empty', 'No records yet. Tap + to add the first one.'));
      $('#btn-load-more').hidden = true;
      return;
    }

    if (!matches.length) {
      $('#ledger-sub').textContent = 'No record matches that search.';
      host.appendChild(el('p', 'list-empty', 'No records match. Try a different word or filter.'));
      $('#btn-load-more').hidden = true;
      return;
    }

    // group into months, newest first
    var groups = [];
    var byMonth = {};
    matches.forEach(function (entry) {
      var key = C.monthKeyOf(entry.date);
      if (!byMonth[key]) {
        byMonth[key] = { key: key, label: C.monthLabelLong(key), entries: [] };
        groups.push(byMonth[key]);
      }
      byMonth[key].entries.push(entry);
    });

    var thisMonthKey = C.monthKeyOf(C.todayIso());
    var shownMonths = narrowed ? groups.length : Math.min(state.visibleMonths, groups.length);
    var monthsAvailable = groups.length;

    $('#ledger-sub').textContent = narrowed
      ? 'Found in ' + groups.length + (groups.length === 1 ? ' month' : ' months')
      : 'Across ' + monthsAvailable + (monthsAvailable === 1 ? ' month' : ' months') +
        ' - newest first';

    groups.slice(0, shownMonths).forEach(function (group) {
      var head = el('div', 'month-head');
      head.appendChild(el('span', 'month-head-label', group.label));

      var count = el('span', 'month-head-count',
        group.entries.length + (group.entries.length === 1 ? ' entry' : ' entries'));
      head.appendChild(count);

      var sum = C.computePnl(group.entries);
      head.appendChild(el('span', 'month-head-net' + (sum.net < 0 ? ' is-loss' : ''),
        formatMoney(sum.net, { showPlus: true })));

      if (group.key === thisMonthKey) head.appendChild(el('span', 'month-head-tag', 'current'));
      host.appendChild(head);

      // Split the month into days. The day header is the tap target that
      // opens that day's full report, so a person can see one day in depth
      // without losing the month's overview.
      var byDate = {};
      var days = [];
      group.entries.forEach(function (entry) {
        if (!byDate[entry.date]) {
          byDate[entry.date] = { date: entry.date, entries: [] };
          days.push(byDate[entry.date]);
        }
        byDate[entry.date].entries.push(entry);
      });

      days.forEach(function (day) {
        day.pnl = C.computePnl(day.entries);
        host.appendChild(buildDayBlock(day, group.key));
      });
    });

    // progressive disclosure: nothing is hidden, but the page stays fast
    var remaining = monthsAvailable - shownMonths;
    var more = $('#btn-load-more');
    more.hidden = remaining <= 0;
    if (remaining > 0) {
      more.textContent = 'Show older records (' + remaining +
        (remaining === 1 ? ' more month' : ' more months') + ')';
    }
  }

  /**
   * Apply the search box and the quick filters to the full history.
   * Matching is deliberately generous - a parent typing "diesel" or "400"
   * should hit, without knowing where either is stored.
   */
  function filterEntries(entries, query, filter) {
    var q = String(query || '').trim().toLowerCase();

    return entries.filter(function (e) {
      var cat = C.CATEGORY[e.type];
      if (!cat) return false;

      if (filter === 'in' && cat.kind !== 'revenue') return false;
      if (filter === 'out' && cat.kind !== 'cost') return false;
      if (filter === 'expense' && e.type !== 'expense') return false;
      if (!q) return true;

      var haystack = [
        cat.short,
        cat.label,
        e.expenseType || '',
        e.note || '',
        e.date,
        C.formatPaise(e.paise),
        String(Math.round(e.paise / 100)),
        typeof e.qtyKg === 'number' ? C.formatQuantity(e.qtyKg) : ''
      ].join(' ').toLowerCase();

      return haystack.indexOf(q) !== -1;
    });
  }

  /**
   * One day inside a month: a tappable header carrying the date, that day's
   * money in / out / net, and its records beneath.
   *
   * The header opens the day detail sheet - the full breakdown for that day -
   * so a single day can be inspected without losing the month around it.
   */
  function buildDayBlock(day, monthKey) {
    var wrap = el('section', 'day-group');

    var head = el('button', 'day-head');
    head.type = 'button';
    head.setAttribute('aria-label',
      'Open the full report for ' + C.reportDateLabel(day.date));

    var parts = C.dateParts(day.date);
    var dateBox = el('div', 'day-date');
    dateBox.appendChild(el('span', 'day-num', String(parts.day)));
    var dow = el('span', 'day-dow', parts.dowShort);
    if (day.date === C.todayIso()) dow.classList.add('is-today');
    dateBox.appendChild(dow);
    head.appendChild(dateBox);

    head.appendChild(el('span', 'day-in',
      day.pnl.revenue.total ? formatMoney(day.pnl.revenue.total) : '\u2014'));
    head.appendChild(el('span', 'day-out',
      day.pnl.costs.total ? formatMoney(day.pnl.costs.total) : '\u2014'));
    head.appendChild(el('span', 'day-net' + (day.pnl.net < 0 ? ' is-loss' : ''),
      formatMoney(day.pnl.net, { showPlus: true })));

    var chev = el('span', 'day-chev', '\u203A');
    chev.setAttribute('aria-hidden', 'true');
    head.appendChild(chev);

    head.addEventListener('click', function () { openDay(day.date, monthKey); });
    addRippleTo(head);
    wrap.appendChild(head);

    var list = el('ul', 'entry-list');
    var LIMIT = 12;
    day.entries.slice(0, LIMIT).forEach(function (entry, index) {
      list.appendChild(buildEntryRow(entry, index, monthKey));
    });

    if (day.entries.length > LIMIT) {
      var li = el('li');
      var more = el('button', 'entry-more',
        '+ ' + (day.entries.length - LIMIT) + ' more \u00B7 open the day');
      more.type = 'button';
      more.addEventListener('click', function () { openDay(day.date, monthKey); });
      li.appendChild(more);
      list.appendChild(li);
    }

    wrap.appendChild(list);
    return wrap;
  }

  /** One tappable record row. */
  function buildEntryRow(entry, index, monthKey) {
    var cat = C.CATEGORY[entry.type];
    var isRevenue = cat.kind === 'revenue';

    var li = el('li');
    var btn = el('button', 'entry ' + (isRevenue ? 'is-revenue' : 'is-cost'));
    btn.type = 'button';
    btn.style.animationDelay = Math.min(index * 18, 220) + 'ms';

    var icon = el('span', 'entry-icon');
    icon.innerHTML = iconSvg(entry.type) || cat.icon;
    icon.setAttribute('aria-hidden', 'true');

    var main = el('span', 'entry-main');
    var name = entry.type === 'expense'
      ? (entry.expenseType || 'Other')
      : cat.short;
    main.appendChild(el('span', 'entry-name', name));

    var metaBits = [];
    // the day, unless the month heading already says it is today
    var rel = relativeDayLabel(entry.date);
    if (rel) {
      metaBits.push(T(rel));
    } else {
      metaBits.push(T(C.reportDateLabel(entry.date)));
    }

    // quantity x rate, so the mill can see how the figure was reached
    if (typeof entry.qtyKg === 'number') {
      var qtyText = C.formatQuantity(entry.qtyKg) + ' kg';
      if (typeof entry.ratePaise === 'number') {
        qtyText += ' \u00D7 ' + C.formatRate(entry.ratePaise) + '/kg';
      }
      metaBits.push(T(qtyText));
    }
    if (entry.note) metaBits.push(entry.note);

    // the category doubles as the row's label: Expenses read by their kind
    if (entry.type !== 'expense') metaBits.push(T(cat.short));
    if (metaBits.length) main.appendChild(el('span', 'entry-meta', metaBits.join(' \u00B7 ')));
    else main.appendChild(el('span', 'entry-meta', entry.type === 'expense' ? T('Expense') : ''));

    var amount = el('span', 'entry-amount',
      (isRevenue ? '+ ' : '\u2212 ') + formatMoney(entry.paise));

    btn.appendChild(icon);
    btn.appendChild(main);
    btn.appendChild(amount);
    btn.addEventListener('click', function () {
      // Parents Mode is view only: a record opens its day report, never the editor.
      if (state.parentMode) { openDay(entry.date, monthKey); return; }
      openModal(null, entry.id);
    });
    addRippleTo(btn);

    li.appendChild(btn);
    return li;
  }

  /* ================================================================ *
   * Render: Stats (screen 2)
   * ================================================================ */

  function renderStats() {
    var keys = C.monthKeysUpTo(state.entries, C.todayIso());
    if (!state.statsMonth || keys.indexOf(state.statsMonth) === -1) {
      state.statsMonth = keys[0];
    }

    var ledger = C.monthLedger(state.entries, state.statsMonth);
    $('#stats-month').textContent = ledger.label;
    fillMonthSelect('#stats-month-select', keys, state.statsMonth);

    $('#btn-stats-next').disabled = state.statsMonth >= keys[0];
    $('#btn-stats-prev').disabled = state.statsMonth <= keys[keys.length - 1];

    // split tabs reflect the chosen side
    Array.prototype.forEach.call(document.querySelectorAll('.split-tab'), function (tab) {
      var on = tab.getAttribute('data-split') === state.statsSide;
      tab.classList.toggle('is-active', on);
      tab.setAttribute('aria-selected', on ? 'true' : 'false');
    });

    renderDonut(ledger);
    renderStatsCompare();
    renderChart(ledger.entries, { from: ledger.from, to: ledger.to });
    renderBestDays(ledger);
    renderTrend();
    applyLanguage();
  }

  /**
   * This month against last month: money in, money out and net, each
   * with the previous month beside it and an arrow for the direction.
   * Spending more is red even though the arrow points up - an increase
   * in costs is not good news.
   */
  function renderStatsCompare() {
    var host = $('#stats-compare');
    if (!host) return;
    host.textContent = '';

    var key = state.statsMonth;
    var prevKey = C.shiftMonthKey(key, -1);
    var cur = C.monthLedger(state.entries, key);
    var prev = C.monthLedger(state.entries, prevKey);

    $('#compare-hint').textContent = prev.isEmpty
      ? C.monthLabelLong(key) + ' has nothing to compare with - ' +
        C.monthLabelLong(prevKey) + ' has no records.'
      : C.monthLabelLong(key) + ' compared with ' + C.monthLabelLong(prevKey) + '.';

    var pill = $('#compare-pill');
    if (prev.isEmpty) {
      pill.textContent = 'no last month';
      pill.className = 'pill';
    }

    function row(label, curPaise, prevPaise, upIsGood) {
      var delta = curPaise - prevPaise;
      var same = delta === 0;
      var pct = prevPaise !== 0 ? (delta / Math.abs(prevPaise)) * 100 : null;
      var good = same ? null : (delta > 0 ? upIsGood : !upIsGood);

      var wrap = el('div', 'compare-row');
      wrap.appendChild(el('span', 'compare-label', label));

      var now = el('span', 'compare-now' + (same ? '' :
        (good ? ' is-good' : ' is-bad')), formatMoney(curPaise));
      wrap.appendChild(now);

      var was = el('span', 'compare-was',
        'was ' + formatMoney(prevPaise));
      wrap.appendChild(was);

      var move = el('span', 'compare-move' + (same ? '' : (good ? ' is-good' : ' is-bad')));
      if (prevPaise === 0) {
        move.textContent = '\u2014';
      } else if (same) {
        move.textContent = 'no change';
      } else {
        move.textContent = (delta > 0 ? '\u25B2 ' : '\u25BC ') +
          Math.abs(pct).toFixed(1) + '%';
      }
      wrap.appendChild(move);
      return wrap;
    }

    if (!prev.isEmpty) {
      host.appendChild(row('Money in', cur.pnl.revenue.total,
        prev.pnl.revenue.total, true));
      host.appendChild(row('Money out', cur.pnl.costs.total,
        prev.pnl.costs.total, false));
      host.appendChild(row('Net', cur.pnl.net, prev.pnl.net, true));

      var netDelta = cur.pnl.net - prev.pnl.net;
      var reading;
      if (netDelta === 0) {
        reading = 'The net is the same as last month.';
      } else if (prev.pnl.net === 0) {
        reading = 'Last month ended at zero, so there is no percentage to give.';
      } else {
        var netPct = Math.abs((netDelta / Math.abs(prev.pnl.net)) * 100).toFixed(1);
        reading = 'The net is ' + netPct + '% ' + (netDelta > 0 ? 'higher' : 'lower') +
          ' than last month.';
      }
      host.appendChild(el('p', 'compare-note', reading));

      if (pill) {
        pill.textContent = netDelta > 0 ? 'up' : (netDelta < 0 ? 'down' : 'same');
        pill.className = 'pill' + (netDelta > 0 ? '' : (netDelta < 0 ? ' is-warning' : ''));
      }
    }
  }

  /**
   * Six months of net profit as bars - the direction of the business at
   * a glance, no chart library, no canvas. Anchored on the month being
   * viewed, so stepping back in time steps the trend with it.
   */
  function renderTrend() {
    var host = $('#trend-chart');
    if (!host) return;
    host.textContent = '';

    var keys = [];
    for (var i = 5; i >= 0; i--) keys.push(C.shiftMonthKey(state.statsMonth, -i));

    var months = keys.map(function (k) {
      var rep = C.monthlyReport(state.entries, k);
      return {
        key: k,
        label: C.monthLabelLong(k).slice(0, 3),
        longLabel: C.monthLabelLong(k),
        net: rep.pnl.net,
        isEmpty: rep.isEmpty
      };
    });

    var peak = 1;
    months.forEach(function (m) { peak = Math.max(peak, Math.abs(m.net)); });

    months.forEach(function (m) {
      var col = el('div', 'trend-col' + (m.key === state.statsMonth ? ' is-current' : ''));
      var track = el('div', 'trend-track');
      var bar = el('div', 'trend-bar' + (m.net < 0 ? ' is-loss' : (m.isEmpty ? ' is-empty' : '')));
      bar.style.height = Math.max(m.isEmpty ? 3 : 6,
        Math.round((Math.abs(m.net) / peak) * 100)) + '%';
      bar.title = m.longLabel + ': ' + formatMoney(m.net, { showPlus: true });
      track.appendChild(bar);
      col.appendChild(track);
      col.appendChild(el('span', 'trend-month', m.label));
      host.appendChild(col);
    });

    var total = months.reduce(function (a, m) { return a + m.net; }, 0);
    var best = months.reduce(function (a, m) { return m.net > a.net ? m : a; }, months[0]);
    var line = '6-month total ' + formatMoney(total, { showPlus: true });
    if (!best.isEmpty) {
      line += ' \u00B7 best month ' + best.longLabel + ' ' +
        formatMoney(best.net, { showPlus: true });
    }
    $('#trend-note').textContent = line;
  }

  var DONUT_COLORS = ['#e05a4e', '#f0913a', '#efc93d', '#8fbf4d', '#4bb3a5',
                      '#4a90d9', '#9b7ede', '#d97ec4'];

  /** A conic-gradient donut with a legend - no chart library, no canvas. */
  function renderDonut(ledger) {
    var donut = $('#donut');
    var legend = $('#donut-legend');
    var empty = $('#donut-empty');
    donut.textContent = '';
    legend.textContent = '';

    var split = C.categorySplit(ledger.entries, state.statsSide);

    if (!split.rows.length) {
      donut.style.background = 'var(--line)';
      empty.hidden = false;
      empty.textContent = state.statsSide === 'costs'
        ? 'No money went out in ' + ledger.label + '.'
        : 'No money came in in ' + ledger.label + '.';
      return;
    }
    empty.hidden = true;

    // build the ring; a single slice just gets a solid ring
    var stops = [];
    var acc = 0;
    split.rows.forEach(function (row, i) {
      var color = DONUT_COLORS[i % DONUT_COLORS.length];
      row.color = color;
      var from = acc;
      acc = Math.min(100, acc + row.pct);
      stops.push(color + ' ' + from.toFixed(2) + '% ' + acc.toFixed(2) + '%');
    });
    donut.style.background = 'conic-gradient(' + stops.join(', ') + ')';

    // centre figure
    var centre = el('div', 'donut-centre');
    centre.appendChild(el('span', 'donut-centre-label',
      state.statsSide === 'costs' ? 'Total out' : 'Total in'));
    centre.appendChild(el('span', 'donut-centre-value', formatMoney(split.total)));
    donut.appendChild(centre);

    split.rows.forEach(function (row) {
      var li = el('li', 'legend-row');

      var chip = el('span', 'legend-pct', Math.round(row.pct) + '%');
      chip.style.background = row.color;
      li.appendChild(chip);

      var icon = el('span', 'legend-icon');
      icon.innerHTML = iconSvg(row.key) || row.icon;
      icon.setAttribute('aria-hidden', 'true');
      li.appendChild(icon);

      li.appendChild(el('span', 'legend-name', row.label));
      li.appendChild(el('span', 'legend-amount', formatMoney(row.paise)));
      legend.appendChild(li);
    });
  }

  function renderBestDays(ledger) {
    var host = $('#best-days');
    host.textContent = '';

    var days = ledger.days.slice().sort(function (a, b) { return b.pnl.net - a.pnl.net; });

    $('#stats-days-pill').textContent =
      days.length + (days.length === 1 ? ' day' : ' days');

    if (!days.length) {
      host.appendChild(el('li', 'list-empty', 'No days recorded this month.'));
      return;
    }

    function row(label, day) {
      var li = el('li', 'best-row');
      li.appendChild(el('span', 'best-label', label));
      li.appendChild(el('span', 'best-date', prettyDate(day.date)));
      li.appendChild(el('span', 'best-net' + (day.pnl.net < 0 ? ' is-loss' : ''),
        formatMoney(day.pnl.net, { showPlus: true })));
      return li;
    }

    host.appendChild(row('Best day', days[0]));
    if (days.length > 1) host.appendChild(row('Quietest day', days[days.length - 1]));

    var totalNet = ledger.pnl.net;
    var avg = Math.round(totalNet / days.length);
    var avgLi = el('li', 'best-row');
    avgLi.appendChild(el('span', 'best-label', 'Average per day'));
    avgLi.appendChild(el('span', 'best-date', days.length + ' days'));
    avgLi.appendChild(el('span', 'best-net', formatMoney(avg, { showPlus: true })));
    host.appendChild(avgLi);
  }

  /** Fill a <select> of months and mark the current one. */
  function fillMonthSelect(selector, keys, current) {
    var sel = $(selector);
    if (!sel) return;
    sel.textContent = '';
    keys.forEach(function (key) {
      var opt = document.createElement('option');
      opt.value = key;
      opt.textContent = C.monthLabelLong(key);
      if (key === current) opt.selected = true;
      sel.appendChild(opt);
    });
  }

  /* ================================================================ *
   * Full refresh
   * ================================================================ */

  function refresh() {
    renderToday();
    renderReport();
    renderLedger();
    renderStats();
    renderLines();
    // the share screen keeps its own dates; seed them from this month once
    if (!state.exportFrom) {
      // default to this month up to today, which is what people share
      var b = C.monthBounds(C.todayIso());
      state.exportFrom = b.from;
      state.exportTo = C.todayIso();
      var ef = $('#export-from');
      var et = $('#export-to');
      if (ef) ef.value = state.exportFrom;
      if (et) et.value = state.exportTo;
    }
    renderExport();
    // custom expense names are derived from the data, so rebuild the chips
    buildExpenseChips();
    // Keep the statement month valid: if its records were all deleted,
    // fall back to the newest month that still has data.
    if (!state.statementMonth) state.statementMonth = initialMonthKey();
    renderStatement();
    // the backup reminder is data-dependent: re-check on every change
    maybeShowBackupNag();
    // keep the chosen language and Parents Mode painted on the new screen
    applyLanguage();
  }

  /* ================================================================ *
   * Add / edit modal
   * ================================================================ */

  function buildTypeGrid() {
    var grid = $('#type-grid');
    grid.textContent = '';

    C.CATEGORY_ORDER.forEach(function (key) {
      var cat = C.CATEGORY[key];
      var btn = el('button', 'type-btn');
      btn.type = 'button';
      btn.setAttribute('data-type', key);

      var icon = el('span', 'type-icon');
      icon.innerHTML = iconSvg(key) || cat.icon;
      icon.setAttribute('aria-hidden', 'true');

      btn.appendChild(icon);
      btn.appendChild(el('span', null, cat.short));
      btn.addEventListener('click', function () {
        state.draftType = key;
        syncTypeSelection();
      });

      grid.appendChild(btn);
    });
  }

  function syncTypeSelection() {
    $$('#type-grid .type-btn').forEach(function (btn) {
      var selected = btn.getAttribute('data-type') === state.draftType;
      btn.classList.toggle('is-selected', selected);
      btn.setAttribute('aria-pressed', selected ? 'true' : 'false');
    });

    var showExpense = state.draftType === 'expense';
    $('#expense-type-fieldset').hidden = !showExpense;

    syncMeasureFields();
  }

  /**
   * Show quantity (and rate) only for the types that use them, and decide
   * whether the amount is typed by hand or computed from qty x rate.
   */
  function syncMeasureFields() {
    var measure = C.measureFor(state.draftType);
    var box = $('#measure-fields');
    var amountInput = $('#input-amount');
    var amountLabel = $('#amount-label');
    var hint = $('#amount-hint');

    if (!measure) {
      box.hidden = true;
      amountInput.readOnly = false;
      amountInput.classList.remove('is-computed');
      amountLabel.textContent = 'Amount';
      hint.hidden = true;
      return;
    }

    box.hidden = false;
    $('#qty-unit').textContent = T(measure.unit);
    $('#rate-field').hidden = !measure.rate;

    if (measure.rate) {
      // husk: amount is derived, so the field is read-only to avoid
      // the total disagreeing with qty x rate
      amountLabel.textContent = 'Amount (calculated)';
      amountInput.readOnly = true;
      amountInput.classList.add('is-computed');
      hint.hidden = false;
      hint.textContent = 'Quantity × Rate';
    } else {
      // oil cake: quantity is recorded but the money is entered directly
      amountLabel.textContent = 'Amount';
      amountInput.readOnly = false;
      amountInput.classList.remove('is-computed');
      hint.hidden = true;
    }

    recalculateAmount();
  }

  /** Fill the amount from quantity x rate for the types that support it. */
  function recalculateAmount() {
    var measure = C.measureFor(state.draftType);
    if (!measure || !measure.rate) return;

    var qty = C.parseQuantity($('#input-qty').value);
    var rate = C.parseRatePaise($('#input-rate').value);

    if (qty === null || rate === null || qty <= 0) {
      $('#input-amount').value = '';
      return;
    }

    var paise = C.amountFromQtyRate(qty, rate);
    $('#input-amount').value = paise === null ? '' : (paise / 100).toFixed(2);
    clearAmountError();
  }

  /** Extra names the user has invented, newest first, deduped. */
  function customExpenseNames() {
    var seen = {};
    var out = [];
    // newest first so a just-added name is a single tap next time
    for (var i = state.entries.length - 1; i >= 0; i--) {
      var e = state.entries[i];
      if (e.type !== 'expense') continue;
      var name = C.sanitizeExpenseLabel(e.expenseType);
      if (!name) continue;
      if (C.EXPENSE_TYPES.indexOf(name) > -1) continue; // already a standard chip
      if (seen[name]) continue;
      seen[name] = true;
      out.push(name);
    }
    return out;
  }

  function buildExpenseChips() {
    var row = $('#expense-types');
    row.textContent = '';

    C.EXPENSE_TYPES.forEach(function (type) {
      var chip = el('button', 'chip', type);
      chip.type = 'button';
      chip.setAttribute('data-expense-type', type);
      chip.setAttribute('role', 'radio');
      chip.addEventListener('click', function () {
        state.draftExpenseType = type;
        syncExpenseSelection();
      });
      row.appendChild(chip);
    });

    // Any custom names already used, so they can be re-picked in one tap.
    customExpenseNames().forEach(function (name) {
      var chip = el('button', 'chip chip-custom', name);
      chip.type = 'button';
      chip.setAttribute('data-expense-type', name);
      chip.setAttribute('role', 'radio');
      chip.title = 'Your own expense name';
      chip.addEventListener('click', function () {
        state.draftExpenseType = name;
        syncExpenseSelection();
      });
      row.appendChild(chip);
    });

    syncExpenseSelection();
  }

  function syncExpenseSelection() {
    var isOther = state.draftExpenseType === C.CUSTOM_EXPENSE_TYPE;

    $$('#expense-types .chip').forEach(function (chip) {
      var selected = chip.getAttribute('data-expense-type') === state.draftExpenseType;
      chip.classList.toggle('is-selected', selected);
      chip.setAttribute('aria-checked', selected ? 'true' : 'false');
    });

    // "Other" reveals a free-text name. A previously typed name is kept so
    // toggling between chips does not lose it.
    var wrap = $('#custom-name-wrap');
    if (wrap) {
      wrap.hidden = !isOther;
      if (isOther) {
        var input = $('#input-custom-name');
        if (input && !input.value) input.value = state.draftCustomName || '';
      }
    }
  }

  function openModal(type, entryId) {
    if (state.parentMode) { viewOnlyToast(); return; }
    state.editingId = entryId || null;

    var amountInput = $('#input-amount');
    var dateInput = $('#input-date');
    var noteInput = $('#input-note');

    amountInput.value = '';
    noteInput.value = '';
    $('#input-qty').value = '';
    $('#input-rate').value = '';
    $('#input-custom-name').value = '';
    state.draftCustomName = '';
    clearAmountError();
    clearMeasureErrors();

    if (entryId) {
      var entry = state.entries.filter(function (e) { return e.id === entryId; })[0];
      if (!entry) { closeModal(); return; }

      state.draftType = entry.type;
      state.draftExpenseType = entry.expenseType || 'Electricity';

      amountInput.value = (entry.paise / 100).toFixed(2);
      dateInput.value = entry.date;
      noteInput.value = entry.note || '';

      if (typeof entry.qtyKg === 'number' && isFinite(entry.qtyKg)) {
        $('#input-qty').value = C.formatQuantity(entry.qtyKg);
      }
      if (typeof entry.ratePaise === 'number' && isFinite(entry.ratePaise)) {
        $('#input-rate').value = (entry.ratePaise / 100).toFixed(2);
      }
      // a custom expense name must be restored into the text box
      if (entry.type === 'expense' &&
          C.EXPENSE_TYPES.indexOf(entry.expenseType) === -1) {
        state.draftCustomName = entry.expenseType;
        $('#input-custom-name').value = entry.expenseType;
      }

      $('#modal-title').textContent = 'Edit record';
      $('#btn-delete').hidden = false;
      $('#btn-save').textContent = 'Update';
    } else {
      state.draftType = type || 'sale';
      if (state.draftType === 'expense') state.draftExpenseType = 'Electricity';

      dateInput.value = C.todayIso();
      $('#modal-title').textContent = 'Add record';
      $('#btn-delete').hidden = true;
      $('#btn-save').textContent = 'Save';
    }

    syncTypeSelection();
    syncExpenseSelection();

    var modal = $('#modal');
    modal.hidden = false;
    document.body.style.overflow = 'hidden';
    translateTree(modal);

    // focus after the sheet slides in, but not on touch (avoids the
    // keyboard covering the sheet on small phones)
    setTimeout(function () {
      var wide = typeof window.matchMedia === 'function'
        ? window.matchMedia('(min-width: 560px)').matches
        : window.innerWidth >= 560;
      if (wide) amountInput.focus();
    }, 320);
  }

  function closeModal() {
    $('#modal').hidden = true;
    document.body.style.overflow = '';
    state.editingId = null;
  }

  function clearAmountError() {
    $('#amount-error').textContent = '';
    $('.amount-wrap').classList.remove('is-invalid');
  }

  function clearMeasureErrors() {
    ['#qty-error', '#rate-error'].forEach(function (sel) {
      var node = $(sel);
      if (node) node.textContent = '';
    });
    $$('.suffix-wrap.is-invalid').forEach(function (n) {
      n.classList.remove('is-invalid');
    });
  }

  function showAmountError(message) {
    $('#amount-error').textContent = T(message);
    var wrap = $('.amount-wrap');
    wrap.classList.remove('is-invalid');
    // restart the shake animation
    void wrap.offsetWidth;
    wrap.classList.add('is-invalid');
    $('#input-amount').focus();
  }

  function handleSubmit(evt) {
    evt.preventDefault();

    var paise = null;

    var date = $('#input-date').value;
    if (!C.isValidIso(date)) {
      toast('Please choose a valid date', true);
      return;
    }

    // --- quantity / rate first (only for the types that use them) ---
    // These must be validated BEFORE the amount: for husk the amount field
    // is read-only and derived from them, so complaining about it first
    // would point the user at a field they cannot type in.
    var measure = C.measureFor(state.draftType);
    var qtyKg;
    var ratePaise;

    clearMeasureErrors();

    if (measure) {
      qtyKg = C.parseQuantity($('#input-qty').value);
      if (qtyKg === null || qtyKg <= 0) {
        $('#qty-error').textContent = T($('#input-qty').value.trim() === ''
          ? 'Enter the quantity'
          : 'Use numbers only, e.g. 1250 or 1250.5');
        $('#input-qty').closest('.suffix-wrap').classList.add('is-invalid');
        $('#input-qty').focus();
        return;
      }

      if (measure.rate) {
        ratePaise = C.parseRatePaise($('#input-rate').value);
        if (ratePaise === null || ratePaise <= 0) {
          $('#rate-error').textContent = T($('#input-rate').value.trim() === ''
            ? 'Enter the rate per kg'
            : 'Use numbers only, e.g. 12.50');
          $('#input-rate').closest('.suffix-wrap').classList.add('is-invalid');
          $('#input-rate').focus();
          return;
        }

        // The amount is always qty x rate - never trust a stale field value.
        var computed = C.amountFromQtyRate(qtyKg, ratePaise);
        if (computed === null || computed <= 0) {
          showAmountError('Quantity and rate give an amount of zero');
          return;
        }
        paise = computed;
      }
    }

    // --- amount, for everything not derived from a rate ---
    if (paise === null) {
      var rawAmount = $('#input-amount').value;
      paise = C.parseAmountToPaise(rawAmount);

      if (paise === null) {
        showAmountError(rawAmount.trim() === ''
          ? 'Enter an amount'
          : 'Use numbers only, e.g. 1250 or 1250.50');
        return;
      }
      if (paise <= 0) {
        showAmountError('Amount must be more than zero');
        return;
      }
      if (paise > 100000000 * 100) { // ₹10 crore sanity ceiling
        showAmountError('That amount looks too large');
        return;
      }
    }

    // --- custom expense name ---
    var expenseType = null;
    if (state.draftType === 'expense') {
      if (state.draftExpenseType === C.CUSTOM_EXPENSE_TYPE) {
        var typed = C.sanitizeExpenseLabel($('#input-custom-name').value);
        if (!typed) {
          toast('Type a name for this expense, or pick another kind', true);
          $('#input-custom-name').focus();
          return;
        }
        expenseType = typed;
      } else {
        expenseType = state.draftExpenseType;
      }
    }

    var note = $('#input-note').value.trim().slice(0, 120);

    if (state.editingId) {
      var target = state.entries.filter(function (e) {
        return e.id === state.editingId;
      })[0];
      if (target) {
        target.type = state.draftType;
        target.paise = paise;
        target.date = date;
        target.note = note || undefined;
        if (state.draftType === 'expense') {
          target.expenseType = expenseType;
        } else {
          delete target.expenseType;
        }
        setMeasureFields(target, qtyKg, ratePaise);
      }
      saveEntries();
      toast('Record updated');
    } else {
      var entry = {
        id: makeId(),
        date: date,
        type: state.draftType,
        paise: paise,
        createdAt: Date.now()
      };
      if (state.draftType === 'expense') {
        entry.expenseType = expenseType;
      }
      setMeasureFields(entry, qtyKg, ratePaise);
      if (note) entry.note = note;

      state.entries.push(entry);
      saveEntries();
      toast(T(C.CATEGORY[state.draftType].short) + ' ' + T('saved'));
    }

    closeModal();
    // refresh first, then point the month screens at what was just saved, so
    // the ledger is built for the right month in one pass
    refresh();
    revealDate(date);
    refresh();
    bumpToday();

    if (!state.storageOk) {
      toast('Saved for now, but this device could not store it', true);
    }
  }

  /**
   * Make sure a record on `date` is actually visible after saving.
   *
   * Saving a backdated entry used to leave the report period unchanged, so
   * the new record did not appear anywhere and looked lost. If the date falls
   * outside the current period, widen the period to cover it.
   */
  function revealDate(date) {
    // Point every month-scoped screen at the month just saved. This runs even
    // when the report range already covers the date: the point is that the
    // ledger the user is looking at is the one holding the new record.
    var savedMonth = C.monthKeyOf(date);
    var moved = state.statsMonth !== savedMonth;
    state.statsMonth = savedMonth;
    // a record may have landed in a month the list is not showing yet
    state.visibleMonths = Math.max(state.visibleMonths, 3);

    var r = currentRange();
    if (date >= r.from && date <= r.to) return moved;   // range already fine

    // A custom range becomes an explicit range spanning both periods, so the
    // user's own choice is respected rather than silently discarded.
    if (state.customFrom && state.customTo) {
      state.customFrom = date < r.from ? date : r.from;
      state.customTo = date > r.to ? date : r.to;
      return;
    }

    // Otherwise jump to the preset that contains the new date. "This month"
    // is preferred because it is the most useful anchor for a mill.
    var month = C.monthKeyBounds(C.monthKeyOf(date));
    var thisMonth = C.presetRange('thisMonth', C.todayIso());
    if (date >= thisMonth.from && date <= thisMonth.to) {
      state.rangeKey = 'thisMonth';
    } else if (date >= month.from && date <= month.to) {
      state.rangeKey = 'lastMonth';
    } else {
      state.rangeKey = 'all';
      state.customFrom = null;
      state.customTo = null;
    }

    // The monthly statement must follow too, or it would still show a month
    // that has nothing to do with what was just saved.
    state.statementMonth = savedMonth;
    return true;
  }

  /** Attach or clear quantity/rate on an entry, so edits never leave strays. */
  function setMeasureFields(entry, qtyKg, ratePaise) {
    if (typeof qtyKg === 'number' && isFinite(qtyKg) && qtyKg > 0) {
      entry.qtyKg = qtyKg;
    } else {
      delete entry.qtyKg;
    }

    if (typeof ratePaise === 'number' && isFinite(ratePaise) && ratePaise > 0) {
      entry.ratePaise = ratePaise;
    } else {
      delete entry.ratePaise;
    }
  }

  function bumpToday() {
    var node = $('#today-net');
    node.classList.remove('bump');
    void node.offsetWidth;
    node.classList.add('bump');
  }

  /**
   * Delete without a confirm dialog: the record goes, and the toast
   * offers Undo for a few seconds. A slip of the thumb on a phone must
   * never cost a record permanently - tapping Undo puts it back exactly
   * where it was.
   */
  function handleDelete() {
    if (state.parentMode) { viewOnlyToast(); return; }
    if (!state.editingId) return;

    var id = state.editingId;
    var index = -1;
    for (var i = 0; i < state.entries.length; i++) {
      if (state.entries[i].id === id) { index = i; break; }
    }
    if (index < 0) { closeModal(); return; }

    var entry = state.entries[index];

    state.entries = state.entries.filter(function (e) { return e.id !== id; });
    saveEntries();
    closeModal();
    refresh();

    toast('Record deleted', false, {
      label: 'Undo',
      duration: 6000,
      onClick: function () {
        var copy = state.entries.slice();
        // back into its old place, clamped in case records moved since
        copy.splice(Math.min(index, copy.length), 0, entry);
        state.entries = copy;
        saveEntries();
        refresh();
        toast('Record restored');
      }
    });
  }

  /* ================================================================ *
   * Export / backup / restore
   * ================================================================ */

  function download(filename, content, mime) {
    downloadBlob(filename, new Blob([content],
      { type: mime || 'text/plain;charset=utf-8' }));
  }

  function timestamp() {
    var d = new Date();
    return d.getFullYear() +
      '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()) +
      '_' + pad(d.getHours()) + pad(d.getMinutes());
  }

  function pad(n) { return n < 10 ? '0' + n : String(n); }

  function exportCurrentCsv() {
    var r = currentRange();
    var entries = C.filterByRange(state.entries, r.from, r.to);
    if (!entries.length) {
      toast('No records in this period', true);
      return;
    }
    download('madhina-rice-mill_' + r.from + '_to_' + r.to + '.csv',
      '\uFEFF' + C.toCsv(entries), 'text/csv;charset=utf-8');
    toast('CSV downloaded');
  }

  function exportAllCsv() {
    if (!state.entries.length) {
      toast('No records to export', true);
      return;
    }
    download('madhina-rice-mill_all-records.csv',
      '\uFEFF' + C.toCsv(state.entries), 'text/csv;charset=utf-8');
    toast('All records exported');
  }

  function backup() {
    if (!state.entries.length) {
      toast('No records to back up', true);
      return;
    }
    var payload = {
      app: 'madhina-rice-mill',
      version: APP_VERSION,
      exportedAt: new Date().toISOString(),
      entries: state.entries
    };
    download('madhina-rice-mill_backup_' + timestamp() + '.json',
      JSON.stringify(payload, null, 2), 'application/json');
    markBackupDone();
    toast('Backup downloaded');
  }

  /* ---- the "take a backup" reminder ---- */

  var KEY_LAST_BACKUP = 'madhina-rice-mill:lastBackupAt';
  var KEY_BACKUP_NAG_UNTIL = 'madhina-rice-mill:backupNagUntil';
  var BACKUP_NAG_DAYS = 7;

  function markBackupDone() {
    if (!storageAvailable) return;
    try {
      window.localStorage.setItem(KEY_LAST_BACKUP, new Date().toISOString());
    } catch (e) { /* private mode: the banner simply stays */ }
    var nag = $('#backup-nag');
    if (nag) nag.hidden = true;
  }

  function daysSinceBackup() {
    if (!storageAvailable) return null;
    var last = null;
    try { last = window.localStorage.getItem(KEY_LAST_BACKUP); } catch (e) { return null; }
    if (!last) return null;
    var at = Date.parse(last);
    if (isNaN(at)) return null;
    return Math.max(0, Math.floor((Date.now() - at) / 86400000));
  }

  /**
   * Records live on one phone and nowhere else, so after a week without
   * a backup the app says so - once, politely, with the button right
   * there. It never shows when there is nothing to lose, and a snooze
   * holds it off for another week.
   */
  function maybeShowBackupNag() {
    var nag = $('#backup-nag');
    if (!nag) return;

    if (!state.entries.length || !state.storageOk) { nag.hidden = true; return; }

    if (storageAvailable) {
      var until = null;
      try { until = window.localStorage.getItem(KEY_BACKUP_NAG_UNTIL); } catch (e) {}
      if (until && Date.now() < Date.parse(until)) { nag.hidden = true; return; }
    }

    var days = daysSinceBackup();
    if (days !== null && days < BACKUP_NAG_DAYS) { nag.hidden = true; return; }

    $('#backup-nag-text').textContent = days === null
      ? 'These records live only on this phone. Download a backup so they can never be lost.'
      : 'It has been ' + days + (days === 1 ? ' day' : ' days') +
        ' since your last backup, and these records live only on this phone.';
    nag.hidden = false;
  }

  function snoozeBackupNag() {
    if (storageAvailable) {
      try {
        window.localStorage.setItem(KEY_BACKUP_NAG_UNTIL,
          new Date(Date.now() + BACKUP_NAG_DAYS * 86400000).toISOString());
      } catch (e) { /* ignore */ }
    }
    var nag = $('#backup-nag');
    if (nag) nag.hidden = true;
  }

  function restore(file) {
    var reader = new FileReader();
    reader.onload = function () {
      var parsed;
      try {
        parsed = JSON.parse(String(reader.result));
      } catch (e) {
        toast('That file is not a valid backup', true);
        return;
      }

      var incoming = sanitizeEntries(
        Array.isArray(parsed) ? parsed : parsed && parsed.entries
      );
      if (!incoming.length) {
        toast('No usable records found in that file', true);
        return;
      }

      // Merge by id so restoring never silently deletes newer records.
      var byId = {};
      state.entries.forEach(function (e) { byId[e.id] = e; });
      var added = 0;
      incoming.forEach(function (e) {
        if (!byId[e.id]) { added++; }
        byId[e.id] = e;
      });

      state.entries = Object.keys(byId).map(function (k) { return byId[k]; });
      saveEntries();
      refresh();
      updateStorageStat();
      // the file just restored IS a backup holding these records
      markBackupDone();
      toast('Restored ' + added + ' new ' +
        (added === 1 ? 'record' : 'records') + ', total ' + state.entries.length);
    };
    reader.onerror = function () { toast('Could not read that file', true); };
    reader.readAsText(file);
  }

  function wipeAll() {
    if (!state.entries.length) {
      toast('There is nothing to delete', true);
      return;
    }
    var ok = window.confirm(T(
      'Delete ALL ' + state.entries.length + ' records?\n\n' +
      'This cannot be undone. Download a backup first if you are not sure.'
    ));
    if (!ok) return;

    var confirmTwice = window.confirm(T('Really delete everything? This is permanent.'));
    if (!confirmTwice) return;

    state.entries = [];
    saveEntries();
    refresh();
    updateStorageStat();
    closeSettings();
    toast('All records deleted');
  }

  function updateStorageStat() {
    var node = $('#storage-stat');
    if (!node) return;

    if (!storageAvailable) {
      node.textContent = 'Warning: this browser is blocking storage. ' +
        'Records will disappear when the page closes. Take a backup now.';
      return;
    }

    var total = 0;
    state.entries.forEach(function (e) { total += e.paise; });
    var savedText = state.entries.length +
      (state.entries.length === 1 ? ' record saved on this device' : ' records saved on this device');
    node.textContent = T(savedText) + ' \u00B7 ' + T('last saved') + ' ' +
      new Date().toLocaleTimeString('en-IN');
  }

  /* ================================================================ *
   * Settings modal
   * ================================================================ */

  function openSettings() {
    updateStorageStat();
    applyLanguage();
    $('#settings').hidden = false;
    document.body.style.overflow = 'hidden';
  }

  function closeSettings() {
    $('#settings').hidden = true;
    document.body.style.overflow = '';
    $('#input-restore').value = '';
  }

  /* A sheet is any full-screen overlay; these keep the body lock in one place. */
  function openSheet(selector) {
    var node = $(selector);
    if (!node) return;
    node.hidden = false;
    document.body.style.overflow = 'hidden';
  }

  function closeSheet(selector) {
    var node = $(selector);
    if (!node) return;
    node.hidden = true;
    document.body.style.overflow = '';
  }

  /* ================================================================ *
   * Range controls
   * ================================================================ */

  function setPreset(key) {
    state.rangeKey = key;
    state.customFrom = null;
    state.customTo = null;
    refresh();
  }

  function applyCustomRange() {
    var from = $('#range-from').value;
    var to = $('#range-to').value;

    if (!C.isValidIso(from) || !C.isValidIso(to)) return;

    if (from > to) {
      toast('The From date is after the To date', true);
      var tmp = from; from = to; to = tmp;
      $('#range-from').value = from;
      $('#range-to').value = to;
    }

    state.customFrom = from;
    state.customTo = to;
    refresh();
  }

  /* ================================================================ *
   * Wire up
   * ================================================================ */

  /* ================================================================ *
   * Day detail sheet - the full report for one day
   * ================================================================ */

  function openDay(date, monthKey) {
    state.openDay = date;

    // the dates to step through: every day in the month that has records
    var bounds = C.monthKeyBounds(monthKey || C.monthKeyOf(date));
    var inMonth = C.filterByRange(state.entries, bounds.from, bounds.to);
    var seen = {};
    state.dayList = [];
    inMonth.forEach(function (e) {
      if (!seen[e.date]) { seen[e.date] = true; state.dayList.push(e.date); }
    });
    state.dayList.sort();
    state.dayShift = state.dayList.indexOf(date);

    renderDaySheet();
    openSheet('#day-modal');
  }

  function renderDaySheet() {
    var date = state.openDay;
    if (!date) return;

    var entries = C.sortNewestFirst(state.entries.filter(function (e) {
      return e.date === date;
    }));
    var pnl = C.computePnl(entries);

    $('#day-modal-title').textContent = C.reportDateLabel(date);
    $('#day-modal-sub').textContent = entries.length +
      (entries.length === 1 ? ' record' : ' records');

    var body = $('#day-modal-body');
    body.textContent = '';

    // headline: net for the day
    var hero = el('div', 'day-hero' + (pnl.net < 0 ? ' is-loss' : ''));
    hero.appendChild(el('span', 'day-hero-label', 'Net for the day'));
    hero.appendChild(el('span', 'day-hero-value',
      formatMoney(pnl.net, { showPlus: true })));
    if (pnl.margin !== null) {
      hero.appendChild(el('span', 'day-hero-sub', 'Margin ' + pnl.margin.toFixed(1) + '%'));
    }
    body.appendChild(hero);

    // money in / money out, each split by kind
    var sides = el('div', 'day-sides');
    [
      ['Money in', C.categorySplit(entries, 'revenue'), 'is-in'],
      ['Money out', C.categorySplit(entries, 'costs'), 'is-out']
    ].forEach(function (side) {
      var box = el('div', 'day-side ' + side[2]);
      var head = el('div', 'day-side-head');
      head.appendChild(el('span', 'day-side-label', side[0]));
      head.appendChild(el('span', 'day-side-total', formatMoney(side[1].total)));
      box.appendChild(head);

      var list = el('ul', 'day-side-list');
      if (!side[1].rows.length) {
        list.appendChild(el('li', 'day-side-empty', 'Nothing recorded'));
      } else {
        side[1].rows.forEach(function (row) {
          var li = el('li');
          li.appendChild(el('span', 'day-side-name', row.icon + ' ' + T(row.label)));
          li.appendChild(el('span', 'day-side-amount', formatMoney(row.paise)));
          list.appendChild(li);
        });
      }
      box.appendChild(list);
      sides.appendChild(box);
    });
    body.appendChild(sides);

    // quantities moved, if any
    var qty = C.rangeReport(state.entries, date, date);
    var qtyRows = [];
    if (qty.totals.huskSellQty) qtyRows.push(['Husk sold', qty.totals.huskSellQty]);
    if (qty.totals.huskBuyQty) qtyRows.push(['Husk bought', qty.totals.huskBuyQty]);
    if (qty.totals.oilcakeSellQty) qtyRows.push(['Oil cake sold', qty.totals.oilcakeSellQty]);

    if (qtyRows.length) {
      var qtyBox = el('div', 'day-qty');
      qtyBox.appendChild(el('h3', 'day-section', 'Quantity moved'));
      var qtyList = el('ul', 'day-qty-list');
      qtyRows.forEach(function (r) {
        var li = el('li');
        li.appendChild(el('span', 'day-qty-name', r[0]));
        li.appendChild(el('span', 'day-qty-value', C.formatQuantity(r[1]) + ' kg'));
        qtyList.appendChild(li);
      });
      qtyBox.appendChild(qtyList);
      body.appendChild(qtyBox);
    }

    // every record that day, tappable to edit
    body.appendChild(el('h3', 'day-section',
      'Records (' + entries.length + ')'));
    var list = el('ul', 'entry-list day-entry-list');
    entries.forEach(function (entry, index) {
      list.appendChild(buildEntryRow(entry, index, C.monthKeyOf(date)));
    });
    body.appendChild(list);

    // stepping
    $('#btn-day-prev').disabled = state.dayShift <= 0;
    $('#btn-day-next').disabled = state.dayShift >= state.dayList.length - 1;
    translateTree($('#day-modal'));
  }

  function stepLinesMonth(delta) {
    var keys = C.monthKeysUpTo(state.entries, C.todayIso());
    var i = keys.indexOf(state.linesMonth);
    if (i === -1) i = 0;
    var next = keys[i - delta];
    if (!next) return;
    state.linesMonth = next;
    renderLines();
  }

  function stepDay(delta) {
    var next = state.dayShift + delta;
    if (next < 0 || next >= state.dayList.length) return;
    state.dayShift = next;
    state.openDay = state.dayList[next];
    renderDaySheet();
  }

  /** Share just the open day as a one-day PDF. */
  function shareOpenDay() {
    var date = state.openDay;
    if (!date) return;
    state.exportFrom = date;
    state.exportTo = date;
    state.exportPreset = null;
    closeSheet('#day-modal');
    showScreen('export');
    var ef = $('#export-from');
    var et = $('#export-to');
    if (ef) ef.value = date;
    if (et) et.value = date;
    renderExport();
    toast('Ready to share ' + C.reportDateLabel(date));
  }

  /** Open a statement day row as the same sheet. */
  function openStatementDay(date) {
    openDay(date, C.monthKeyOf(date));
  }

  /* ================================================================ *
   * Business lines - a P&L per line, reconciled to the total
   * ================================================================ */

  function linesRange() {
    var key = state.linesMonth || C.monthKeyOf(C.todayIso());
    var b = C.monthKeyBounds(key);
    return { key: key, from: b.from, to: b.to };
  }

  function renderLines() {
    var keys = C.monthKeysUpTo(state.entries, C.todayIso());
    if (!state.linesMonth || keys.indexOf(state.linesMonth) === -1) {
      state.linesMonth = keys[0];
    }
    var range = linesRange();
    var data = C.lineReports(state.entries, range.from, range.to);

    $('#lines-month').textContent = C.monthLabelLong(range.key);
    fillMonthSelect('#lines-month-select', keys, range.key);
    $('#btn-lines-next').disabled = range.key >= keys[0];
    $('#btn-lines-prev').disabled = range.key <= keys[keys.length - 1];

    Array.prototype.forEach.call(document.querySelectorAll('#lines-tabs .split-tab'), function (t) {
      var on = t.getAttribute('data-lines-view') === state.linesView;
      t.classList.toggle('is-active', on);
      t.setAttribute('aria-selected', on ? 'true' : 'false');
    });

    var host = $('#lines-view');
    host.textContent = '';
    var husk = huskOf(range);
    if (state.linesView === 'share') renderLineShares(host, data);
    else renderLineCompare(host, data, husk);

    renderReconciliation(data);
    renderHusk(husk);
    renderStock();
    renderLinePreview(data);
    applyLanguage();
  }

  /** Revenue per line as a simple stacked bar - readable at a glance. */
  function renderLineCompare(host, data, husk) {
    var peak = Math.max.apply(null, data.lines.map(function (l) {
      return Math.max(l.moneyIn, Math.abs(l.net));
    }).concat([1]));

    data.lines.forEach(function (line) {
      var card = el('article', 'line-card' + (line.isEmpty ? ' is-empty' : ''));

      var head = el('div', 'line-head');
      var icon = el('span', 'line-icon');
      icon.innerHTML = iconSvg(line.key) || line.icon;
      icon.setAttribute('aria-hidden', 'true');
      head.appendChild(icon);

      var titles = el('div', 'line-titles');
      titles.appendChild(el('span', 'line-name', line.name));
      titles.appendChild(el('span', 'line-sub', line.subtitle));
      head.appendChild(titles);

      var netNode = el('span', 'line-net' + (line.net < 0 ? ' is-loss' : ''),
        formatMoney(line.net, { showPlus: true }));
      head.appendChild(netNode);
      card.appendChild(head);

      if (line.isEmpty) {
        card.appendChild(el('p', 'line-empty', state.lang === 'ta'
          ? T(line.name) + ' பதிவுகள் இந்த மாதத்தில் இல்லை.'
          : 'No ' + line.name.toLowerCase() + ' records this month.'));
        host.appendChild(card);
        return;
      }

      // the plain reading of a P&L: money in, money out, what is left
      var rows = el('dl', 'line-rows');
      [
        ['Money in', line.moneyIn, 'is-in'],
        ['Money out', line.moneyOut, 'is-out'],
        ['Kept', line.net, line.net < 0 ? 'is-out' : 'is-in']
      ].forEach(function (r) {
        var wrap = el('div', 'line-row ' + r[2]);
        wrap.appendChild(el('dt', null, r[0]));
        wrap.appendChild(el('dd', null, formatMoney(r[1])));
        rows.appendChild(wrap);
      });
      card.appendChild(rows);

      // bars, so the comparison is visual as well as numeric
      var bars = el('div', 'line-bars');
      [
        ['in', line.moneyIn],
        ['out', line.moneyOut]
      ].forEach(function (b) {
        var track = el('div', 'line-bar-track');
        var fill = el('div', 'line-bar-fill is-' + b[0]);
        fill.style.width = Math.max(1, Math.round((b[1] / peak) * 100)) + '%';
        track.appendChild(fill);
        bars.appendChild(track);
      });
      card.appendChild(bars);

      // the one number a mill asks about a line
      var facts = el('p', 'line-facts');
      var bits = [];
      if (line.margin !== null) bits.push(T('Margin ' + line.margin.toFixed(1) + '%'));
      if (line.quantity.huskSellQty) {
        bits.push(T(C.formatQuantity(line.quantity.huskSellQty) + ' kg husk sold'));
      }
      if (line.quantity.huskBuyQty) {
        bits.push(T(C.formatQuantity(line.quantity.huskBuyQty) + ' kg husk bought'));
      }
      if (line.quantity.oilcakeSellQty) {
        bits.push(T(C.formatQuantity(line.quantity.oilcakeSellQty) + ' kg oil cake sold'));
      }
      if (line.ratePerKg !== null) {
        bits.push(T('about ' + C.formatRate(line.ratePerKg) + '/kg'));
      }
      bits.push(T(line.dayCount + (line.dayCount === 1 ? ' day' : ' days')));
      facts.textContent = bits.join(' \u00B7 ');
      card.appendChild(facts);

      if (line.takesNoInput) {
        card.appendChild(el('p', 'line-note', T('Money out: ' + line.takesNoInput + '.')));
      }

      // the husk line states its per-kilo profit, the figure a trade runs on
      if (line.key === 'husk' && husk && husk.profitPerKgPaise !== null) {
        card.appendChild(el('p', 'line-profit',
          T('Profit ' + C.formatRate(husk.profitPerKgPaise) + ' per kg \u00B7 ' +
          formatMoney(husk.profitOnSoldPaise, { showPlus: true }) + ' on ' +
          C.formatQuantity(husk.sell.qtyKg) + ' kg sold')));
      }

      var openIt = el('button', 'btn btn-ghost btn-small btn-block', 'See the days');
      openIt.type = 'button';
      openIt.addEventListener('click', function () {
        // jump to that line's detail by opening the Share screen for it
        state.linePick = line.key;
        renderLines();
        var target = $('#line-preview');
        if (target && target.scrollIntoView) target.scrollIntoView({ behavior: 'smooth' });
      });
      card.appendChild(openIt);

      host.appendChild(card);
    });
  }

  /** Who is carrying the profit - a share of the total, as bars. */
  function renderLineShares(host, data) {
    var totalNet = data.total.net;

    if (totalNet === 0) {
      host.appendChild(el('p', 'empty-note',
        'The three lines cancel out this month, so there is no share to show.'));
      return;
    }

    var list = el('ul', 'share-list');
    data.lines.forEach(function (line) {
      var pct = totalNet !== 0 ? (line.net / totalNet) * 100 : 0;
      var li = el('li', 'share-row');

      var top = el('div', 'share-top');
      top.appendChild(el('span', 'share-name', line.icon + ' ' + T(line.name)));
      top.appendChild(el('span', 'share-pct' + (pct < 0 ? ' is-loss' : ''),
        (pct >= 0 ? '' : '\u2212') + Math.abs(pct).toFixed(1) + '%'));
      li.appendChild(top);

      var track = el('div', 'share-track');
      var fill = el('div', 'share-fill' + (line.net < 0 ? ' is-loss' : ''));
      fill.style.width = Math.max(1, Math.min(100, Math.abs(pct))) + '%';
      track.appendChild(fill);
      li.appendChild(track);

      li.appendChild(el('span', 'share-amount',
        formatMoney(line.net, { showPlus: true }) + ' of ' +
        formatMoney(totalNet, { showPlus: true })));
      list.appendChild(li);
    });
    host.appendChild(list);

    host.appendChild(el('p', 'share-note',
      'Share of the ' + formatMoney(totalNet, { showPlus: true }) +
      ' the three lines made between them - before shared expenses.'));
  }

  /**
   * The reconciliation. This is the part that makes a per-line report
   * trustworthy: it shows the lines adding up to the same net figure the rest
   * of the app reports.
   */
  function renderReconciliation(data) {
    var host = $('#recon-body');
    host.textContent = '';

    var pill = $('#recon-pill');
    pill.textContent = data.balanced ? 'adds up' : 'does not add up';
    pill.className = 'pill' + (data.balanced ? '' : ' is-warning');

    var table = el('table', 'recon-table');
    var thead = el('thead');
    var hr = el('tr');
    ['', 'Money in', 'Money out', 'Kept'].forEach(function (label, i) {
      var th = el('th', i === 0 ? 'recon-label' : 'num', label);
      th.scope = 'col';
      hr.appendChild(th);
    });
    thead.appendChild(hr);
    table.appendChild(thead);

    var tbody = el('tbody');
    data.lines.forEach(function (line) {
      var tr = el('tr');
      var name = el('th', 'recon-label');
      name.scope = 'row';
      var reconIc = el('span', 'recon-icon');
      reconIc.innerHTML = iconSvg(line.key) || line.icon;
      name.appendChild(reconIc);
      name.appendChild(document.createTextNode(' ' + line.name));
      tr.appendChild(name);
      tr.appendChild(el('td', 'num', formatMoney(line.moneyIn)));
      tr.appendChild(el('td', 'num', formatMoney(line.moneyOut)));
      tr.appendChild(el('td', 'num' + (line.net < 0 ? ' is-loss' : ''),
        formatMoney(line.net, { showPlus: true })));
      tbody.appendChild(tr);
    });

    // expenses are shared - no single line owns them
    var expTr = el('tr', 'is-shared');
    var expName = el('th', 'recon-label');
    expName.scope = 'row';
    var expIc = el('span', 'recon-icon');
    expIc.innerHTML = iconSvg('expense');
    expName.appendChild(expIc);
    expName.appendChild(document.createTextNode(' Expenses'));
    expName.appendChild(el('span', 'recon-tag', 'shared'));
    expTr.appendChild(expName);
    expTr.appendChild(el('td', 'num', '\u2014'));
    expTr.appendChild(el('td', 'num', formatMoney(data.expenses)));
    expTr.appendChild(el('td', 'num is-loss', '\u2212 ' + formatMoney(data.expenses)));
    tbody.appendChild(expTr);

    table.appendChild(tbody);

    var tfoot = el('tfoot');
    var tr = el('tr', 'row-total');
    tr.appendChild(el('th', 'recon-label', 'Net for the month'));
    tr.appendChild(el('td', 'num', formatMoney(data.overall.revenue.total)));
    tr.appendChild(el('td', 'num', formatMoney(data.overall.costs.total)));
    tr.appendChild(el('td', 'num' + (data.overall.net < 0 ? ' is-loss' : ''),
      formatMoney(data.overall.net, { showPlus: true })));
    tfoot.appendChild(tr);
    table.appendChild(tfoot);

    host.appendChild(table);
    host.appendChild(el('p', 'recon-note',
      'The three lines kept ' + formatMoney(data.total.net, { showPlus: true }) +
      '. Take away the shared expenses of ' + formatMoney(data.expenses) +
      ' and you get ' + formatMoney(data.overall.net, { showPlus: true }) +
      ' - the same net the Records and Sheet tabs show.'));

    if (!data.balanced) {
      host.appendChild(el('p', 'field-error',
        'These figures do not reconcile. Please send a backup file so this can be checked.'));
    }
  }

  /** The husk trade for a range, ready for the screen. */
  function huskOf(range) {
    return C.huskDetail(state.entries, range.from, range.to);
  }

  /**
   * Husk bought vs sold: three figures side by side, then a day-by-day table
   * with both directions as their own columns. Nothing is netted.
   */
  function renderHusk(husk) {
    var cards = $('#husk-cards');
    cards.textContent = '';

    $('#husk-pill').textContent = husk.isEmpty ? 'no husk yet' : husk.dayCount +
      (husk.dayCount === 1 ? ' day' : ' days');

    var figures = [
      {
        label: 'Bought',
        paise: husk.buy.paise,
        qty: husk.buy.qtyKg,
        rate: husk.buy.avgRatePaise,
        count: husk.buy.count,
        cls: 'is-out'
      },
      {
        label: 'Sold',
        paise: husk.sell.paise,
        qty: husk.sell.qtyKg,
        rate: husk.sell.avgRatePaise,
        count: husk.sell.count,
        cls: 'is-in'
      },
      {
        label: 'Kept',
        paise: husk.netPaise,
        qty: husk.qtyBalance,
        rate: husk.spreadPaise,
        count: null,
        cls: husk.netPaise < 0 ? 'is-out' : 'is-in',
        isSpread: true
      }
    ];

    figures.forEach(function (f) {
      var box = el('div', 'husk-card ' + f.cls);
      box.appendChild(el('span', 'husk-card-label', f.label));
      box.appendChild(el('span', 'husk-card-money', formatMoney(f.paise)));

      var bits = [];
      if (f.isSpread) {
        if (f.rate !== null) bits.push(T(C.formatRate(f.rate) + '/kg spread'));
        if (f.qty !== 0) {
          bits.push(T((f.qty > 0 ? '+' : '') + C.formatQuantity(f.qty) + ' kg'));
        }
      } else {
        if (f.qty) bits.push(T(C.formatQuantity(f.qty) + ' kg'));
        if (f.rate !== null) bits.push(T(C.formatRate(f.rate) + '/kg'));
        if (!f.qty && f.count) bits.push(T(f.count + (f.count === 1 ? ' entry' : ' entries')));
      }
      box.appendChild(el('span', 'husk-card-sub', bits.join(' \u00B7 ') || '\u2014'));
      cards.appendChild(box);
    });

    // ---- the profit: buying rate, selling rate, profit per kilo ----
    var profitBox = $('#husk-profit');
    if (profitBox) {
      profitBox.textContent = '';
      if (!husk.isEmpty) {
        var profitFigs = [
          ['Buying rate',
            husk.buy.avgRatePaise !== null
              ? C.formatRate(husk.buy.avgRatePaise) + '/kg' : '\u2014', ''],
          ['Selling rate',
            husk.sell.avgRatePaise !== null
              ? C.formatRate(husk.sell.avgRatePaise) + '/kg' : '\u2014', ''],
          ['Profit per 1 kg',
            husk.profitPerKgPaise !== null
              ? C.formatRate(husk.profitPerKgPaise) + '/kg' : '\u2014',
            husk.profitPerKgPaise !== null && husk.profitPerKgPaise < 0
              ? 'is-loss' : 'is-profit'],
          ['On ' + (husk.sell.qtyKg ? C.formatQuantity(husk.sell.qtyKg) : '0') + ' kg sold',
            husk.profitOnSoldPaise !== null
              ? formatMoney(husk.profitOnSoldPaise, { showPlus: true }) : '\u2014',
            husk.profitOnSoldPaise !== null && husk.profitOnSoldPaise < 0
              ? 'is-loss' : 'is-profit']
        ];
        profitFigs.forEach(function (f) {
          var box = el('div', 'husk-profit-cell ' + f[2]);
          box.appendChild(el('span', 'husk-profit-label', f[0]));
          box.appendChild(el('span', 'husk-profit-value', f[1]));
          profitBox.appendChild(box);
        });
        profitBox.hidden = false;
      } else {
        profitBox.hidden = true;
      }
    }

    // ---- the table ----
    var head = $('#husk-head');
    var body = $('#husk-body');
    var foot = $('#husk-foot');
    head.textContent = '';
    body.textContent = '';
    foot.textContent = '';

    var COLS = [
      { key: 'date', label: 'Date', align: 'left' },
      { key: 'buyQty', label: 'Bought kg', align: 'right' },
      { key: 'buyPaise', label: 'Bought Rs', align: 'right' },
      { key: 'buyRate', label: 'Buy rate', align: 'right' },
      { key: 'sellQty', label: 'Sold kg', align: 'right' },
      { key: 'sellPaise', label: 'Sold Rs', align: 'right' },
      { key: 'sellRate', label: 'Sell rate', align: 'right' },
      { key: 'netPaise', label: 'Kept Rs', align: 'right' }
    ];

    var hr = el('tr');
    COLS.forEach(function (c) {
      var th = el('th', c.align === 'right' ? 'num' : 'husk-col-date', c.label);
      th.scope = 'col';
      hr.appendChild(th);
    });
    head.appendChild(hr);

    if (!husk.days.length) {
      var tr = el('tr');
      var td = el('td', 'doc-empty', 'No husk bought or sold in ' + husk.label + '.');
      td.colSpan = COLS.length;
      tr.appendChild(td);
      body.appendChild(tr);
    } else {
      husk.days.forEach(function (d) {
        var tr = el('tr');

        var dateTd = el('td', 'husk-col-date', d.dateShort);
        dateTd.setAttribute('data-label', 'Date');
        tr.appendChild(dateTd);

        function cell(label, text, cls) {
          var td = el('td', 'num' + (cls ? ' ' + cls : ''), text);
          td.setAttribute('data-label', label);
          return td;
        }

        tr.appendChild(cell('Bought kg', d.buyQty ? C.formatQuantity(d.buyQty) : '\u2014'));
        tr.appendChild(cell('Bought Rs', d.buyPaise ? formatMoney(d.buyPaise) : '\u2014'));
        tr.appendChild(cell('Buy rate', d.buyQty ? C.formatRate(Math.round(d.buyPaise / d.buyQty)) : '\u2014'));
        tr.appendChild(cell('Sold kg', d.sellQty ? C.formatQuantity(d.sellQty) : '\u2014'));
        tr.appendChild(cell('Sold Rs', d.sellPaise ? formatMoney(d.sellPaise) : '\u2014'));
        tr.appendChild(cell('Sell rate', d.sellQty ? C.formatRate(Math.round(d.sellPaise / d.sellQty)) : '\u2014'));
        var keptTd = cell('Kept Rs', formatMoney(d.netPaise, { showPlus: true }),
          d.netPaise < 0 ? 'is-loss' : '');
        keptTd.classList.add('husk-kept');
        tr.appendChild(keptTd);

        body.appendChild(tr);
      });
    }

    // totals row - both sides summed, kept as the difference
    var ttr = el('tr', 'row-total');
    var totalLabel = el('td', 'husk-col-date', 'TOTAL');
    ttr.appendChild(totalLabel);
    ttr.appendChild(el('td', 'num', husk.buy.qtyKg ? C.formatQuantity(husk.buy.qtyKg) : '\u2014'));
    ttr.appendChild(el('td', 'num', formatMoney(husk.buy.paise)));
    ttr.appendChild(el('td', 'num',
      husk.buy.avgRatePaise !== null ? C.formatRate(husk.buy.avgRatePaise) : '\u2014'));
    ttr.appendChild(el('td', 'num', husk.sell.qtyKg ? C.formatQuantity(husk.sell.qtyKg) : '\u2014'));
    ttr.appendChild(el('td', 'num', formatMoney(husk.sell.paise)));
    ttr.appendChild(el('td', 'num',
      husk.sell.avgRatePaise !== null ? C.formatRate(husk.sell.avgRatePaise) : '\u2014'));
    var footKept = el('td', 'num husk-kept' + (husk.netPaise < 0 ? ' is-loss' : ''),
      formatMoney(husk.netPaise, { showPlus: true }));
    ttr.appendChild(footKept);
    foot.appendChild(ttr);

    // a plain-language reading, so the numbers are not left to interpretation
    var bits = [];
    if (state.lang === 'ta') {
      if (husk.isEmpty) {
        $('#husk-note').textContent =
          taDateToken(husk.label) + ' இல் உமி வாங்கவும் இல்லை விற்கவும் இல்லை.';
        return;
      }
      if (husk.buy.qtyKg) {
        bits.push(C.formatQuantity(husk.buy.qtyKg) + ' கி.கி வாங்கியது, தொகை ' +
          formatMoney(husk.buy.paise) + ', சுமார் ' +
          C.formatRate(husk.buy.avgRatePaise) + '/கி.கி');
      }
      if (husk.sell.qtyKg) {
        bits.push(C.formatQuantity(husk.sell.qtyKg) + ' கி.கி விற்றது, தொகை ' +
          formatMoney(husk.sell.paise) + ', சுமார் ' +
          C.formatRate(husk.sell.avgRatePaise) + '/கி.கி');
      }
      var taNote = bits.join(', ');
      taNote += '. உமி வணிகம் வைத்தது ' + formatMoney(husk.netPaise, { showPlus: true });
      if (husk.spreadPaise !== null) {
        taNote += ', வாங்கும் விற்கும் விலைகளுக்கு இடையே ' +
          C.formatRate(husk.spreadPaise) + '/கி.கி வேறுபாடு';
      }
      taNote += '.';
      if (husk.profitPerKgPaise !== null && husk.sell.qtyKg) {
        taNote += ' விற்ற ஒவ்வொரு கி.கியும் ' + C.formatRate(husk.profitPerKgPaise) +
          ' ஈட்டியது, எனவே விற்ற ' + C.formatQuantity(husk.sell.qtyKg) +
          ' கி.கி ' + formatMoney(husk.profitOnSoldPaise) + ' ஈட்டியது.';
      }
      if (husk.qtyBalance > 0) {
        taNote += ' வாங்கியதை விட ' + C.formatQuantity(husk.qtyBalance) +
          ' கி.கி அதிகம் வாங்கியுள்ளது, எனவே அது இன்னும் இருப்பில் உள்ளது.';
      } else if (husk.qtyBalance < 0) {
        taNote += ' வாங்கியதை விட ' + C.formatQuantity(Math.abs(husk.qtyBalance)) +
          ' கி.கி அதிகம் விற்றது, அது முந்தைய மாத இருப்பிலிருந்து வந்தது.';
      }
      $('#husk-note').textContent = taNote;
      return;
    }
    if (husk.isEmpty) {
      bits.push('No husk bought or sold in ' + husk.label + '.');
    } else {
      if (husk.buy.qtyKg) {
        bits.push('Bought ' + C.formatQuantity(husk.buy.qtyKg) + ' kg for ' +
          formatMoney(husk.buy.paise) + ' at about ' +
          C.formatRate(husk.buy.avgRatePaise) + '/kg');
      }
      if (husk.sell.qtyKg) {
        bits.push('sold ' + C.formatQuantity(husk.sell.qtyKg) + ' kg for ' +
          formatMoney(husk.sell.paise) + ' at about ' +
          C.formatRate(husk.sell.avgRatePaise) + '/kg');
      }
      var sentence = bits.join(', ');
      sentence += '. The husk trade kept ' + formatMoney(husk.netPaise, { showPlus: true });
      if (husk.spreadPaise !== null) {
        sentence += ', a spread of ' + C.formatRate(husk.spreadPaise) + '/kg between buying and selling';
      }
      sentence += '.';
      if (husk.profitPerKgPaise !== null && husk.sell.qtyKg) {
        sentence += ' Every kilo sold earned ' + C.formatRate(husk.profitPerKgPaise) +
          ', so the ' + C.formatQuantity(husk.sell.qtyKg) + ' kg sold earned ' +
          formatMoney(husk.profitOnSoldPaise) + '.';
      }
      if (husk.qtyBalance > 0) {
        sentence += ' ' + C.formatQuantity(husk.qtyBalance) +
          ' kg more was bought than sold, so it is still in stock.';
      } else if (husk.qtyBalance < 0) {
        sentence += ' ' + C.formatQuantity(Math.abs(husk.qtyBalance)) +
          ' kg more was sold than bought, so it came from stock held from an earlier month.';
      }
      $('#husk-note').textContent = sentence;
      return;
    }
    $('#husk-note').textContent = bits.join(' ');
  }

  /**
   * All-time husk stock: bought, sold, what is still in the godown.
   * Deliberately not month-scoped - stock carries across months, so the
   * only honest number is the one over every record.
   */
  function renderStock() {
    var host = $('#stock-body');
    if (!host) return;
    host.textContent = '';

    var st = C.huskStock(state.entries);
    var pill = $('#stock-pill');

    if (st.isEmpty) {
      if (pill) { pill.textContent = 'no husk yet'; pill.className = 'pill'; }
      host.appendChild(el('p', 'empty-note',
        'No husk bought or sold yet, so there is no stock to show.'));
      return;
    }

    var left = st.leftKg;
    if (pill) {
      pill.textContent = left > 0 ? 'in stock' : (left < 0 ? 'from stock' : 'all sold');
      pill.className = 'pill' + (left < 0 ? ' is-warning' : '');
    }

    var grid = el('div', 'stock-figures');
    [
      ['Bought', st.boughtKg, ''],
      ['Sold', st.soldKg, ''],
      [left < 0 ? 'Shortfall' : 'Still in stock', left,
        left < 0 ? 'is-out' : 'is-in']
    ].forEach(function (f) {
      var box = el('div', 'stock-figure ' + f[2]);
      box.appendChild(el('span', 'stock-label', f[0]));
      box.appendChild(el('span', 'stock-value',
        (f[1] > 0 && f[0] !== 'Bought' && f[0] !== 'Sold' ? '+' : '') +
        C.formatQuantity(f[1]) + ' kg'));
      grid.appendChild(box);
    });
    host.appendChild(grid);

    var note;
    if (left > 0) {
      note = C.formatQuantity(left) + ' kg is still in the godown - ' +
        C.formatQuantity(st.boughtKg) + ' kg bought, ' +
        C.formatQuantity(st.soldKg) + ' kg sold, across every record.';
    } else if (left < 0) {
      note = C.formatQuantity(Math.abs(left)) + ' kg more was sold than bought, ' +
        'so that came out of stock held from earlier periods.';
    } else {
      note = 'Everything bought has been sold - nothing left in the godown.';
    }
    host.appendChild(el('p', 'stock-note', note));
  }

  /** Preview of whichever line report is selected for sharing. */
  function renderLinePreview(data) {
    var host = $('#line-preview');
    if (!host) return;
    host.textContent = '';

    $$('#line-pick .filter-chip').forEach(function (chip) {
      chip.classList.toggle('is-active',
        chip.getAttribute('data-line') === state.linePick);
    });

    var head = el('div', 'export-preview-head');
    if (state.linePick === 'all') {
      head.appendChild(el('span', 'export-preview-label',
        'All three lines \u00B7 ' + C.monthLabelLong(state.linesMonth)));
      head.appendChild(el('span', 'export-preview-days', 'one PDF each'));
      host.appendChild(head);
      data.lines.forEach(function (line) {
        var row = el('div', 'preview-line');
        row.appendChild(el('span', 'preview-line-name', line.icon + ' ' + T(line.name)));
        row.appendChild(el('span', 'preview-line-net' + (line.net < 0 ? ' is-loss' : ''),
          formatMoney(line.net, { showPlus: true })));
        host.appendChild(row);
      });
      return;
    }

    if (state.linePick === 'huskdetail') {
      var husk = huskOf(linesRange());
      head.appendChild(el('span', 'export-preview-label', 'Husk detail \u00B7 ' + husk.label));
      head.appendChild(el('span', 'export-preview-days',
        husk.dayCount + (husk.dayCount === 1 ? ' day' : ' days')));
      host.appendChild(head);

      if (husk.isEmpty) {
        host.appendChild(el('p', 'empty-note', 'No husk bought or sold this month.'));
        $('#btn-line-pdf').disabled = true;
        return;
      }
      $('#btn-line-pdf').disabled = false;

      var hg = el('dl', 'export-figures');
      [
        ['Bought', formatMoney(husk.buy.paise), 'is-out'],
        ['Sold', formatMoney(husk.sell.paise), 'is-in'],
        ['Kept', formatMoney(husk.netPaise, { showPlus: true }),
          husk.netPaise < 0 ? 'is-out' : 'is-in'],
        ['Profit / kg',
          husk.profitPerKgPaise !== null
            ? C.formatRate(husk.profitPerKgPaise) + '/kg' : '\u2014',
          husk.profitPerKgPaise !== null && husk.profitPerKgPaise < 0
            ? 'is-out' : 'is-in'],
        ['Profit on sold',
          husk.profitOnSoldPaise !== null
            ? formatMoney(husk.profitOnSoldPaise, { showPlus: true }) : '\u2014',
          husk.profitOnSoldPaise !== null && husk.profitOnSoldPaise < 0
            ? 'is-out' : 'is-in']
      ].forEach(function (r) {
        var wrap = el('div', 'export-figure ' + r[2]);
        wrap.appendChild(el('dt', null, r[0]));
        wrap.appendChild(el('dd', null, r[1]));
        hg.appendChild(wrap);
      });
      host.appendChild(hg);
      return;
    }

    var line = data.lines.filter(function (l) { return l.key === state.linePick; })[0];
    head.appendChild(el('span', 'export-preview-label', T(line.name) + ' \u00B7 ' + T(data.label)));
    head.appendChild(el('span', 'export-preview-days',
      line.dayCount + (line.dayCount === 1 ? ' day' : ' days')));
    host.appendChild(head);

    if (line.isEmpty) {
      host.appendChild(el('p', 'empty-note', state.lang === 'ta'
        ? T(line.name) + ' இந்த மாதத்தில் எதுவும் பதிவாகவில்லை.'
        : 'Nothing recorded for ' + line.name + ' this month.'));
      $('#btn-line-pdf').disabled = true;
      return;
    }
    $('#btn-line-pdf').disabled = false;

    var grid = el('dl', 'export-figures');
    [
      ['Money in', formatMoney(line.moneyIn), 'is-in'],
      ['Money out', formatMoney(line.moneyOut), 'is-out'],
      ['Kept', formatMoney(line.net, { showPlus: true }), line.net < 0 ? 'is-out' : 'is-in']
    ].forEach(function (r) {
      var wrap = el('div', 'export-figure ' + r[2]);
      wrap.appendChild(el('dt', null, r[0]));
      wrap.appendChild(el('dd', null, r[1]));
      grid.appendChild(wrap);
    });
    host.appendChild(grid);
  }

  /* ================================================================ *
   * Share a report (PDF / CSV over any date range)
   * ================================================================ */

  /** The range currently chosen on the Share screen, clamped to real dates. */
  function exportRange() {
    var today = C.todayIso();
    var from = state.exportFrom || C.monthBounds(today).from;
    var to = state.exportTo || today;

    // A reversed range is a slip, not a request: swap it rather than
    // silently producing an empty report.
    if (from > to) { var t = from; from = to; to = t; }
    return { from: from, to: to };
  }

  /** Preset windows for the Share screen, using the real calendar. */
  function exportPresetRange(key) {
    var today = C.todayIso();
    var preset = C.presetRange(key, today);

    if (key === 'last30') {
      return { from: C.addDaysIso(today, -29), to: today };
    }
    if (!preset || key === 'all') {
      // everything ever recorded
      var bounds = C.boundsOf(state.entries) || { from: today, to: today };
      return { from: bounds.from, to: bounds.to };
    }
    return { from: preset.from, to: preset.to };
  }

  function setExportRange(from, to, presetKey) {
    state.exportFrom = from;
    state.exportTo = to;
    state.exportPreset = presetKey || null;
    $('#export-from').value = from;
    $('#export-to').value = to;
    renderExport();
  }

  function renderExport() {
    var range = exportRange();
    var report = C.rangeReport(state.entries, range.from, range.to);
    state.lastPdf = null;   // preview changed, so any built file is stale

    $('#export-error').textContent = '';

    // presets reflect what is actually selected
    $$('#export-presets .filter-chip').forEach(function (chip) {
      chip.classList.toggle('is-active',
        chip.getAttribute('data-export-range') === state.exportPreset);
    });

    renderExportPreview(report);
    applyLanguage();
  }

  function renderExportPreview(report) {
    var host = $('#export-preview');
    host.textContent = '';

    var head = el('div', 'export-preview-head');
    head.appendChild(el('span', 'export-preview-label', report.label));
    head.appendChild(el('span', 'export-preview-days',
      report.dayCount + (report.dayCount === 1 ? ' day' : ' days')));
    host.appendChild(head);

    if (report.isEmpty) {
      host.appendChild(el('p', 'empty-note',
        'No records between those dates. Choose a wider range.'));
      $('#btn-share-pdf').disabled = true;
      $('#export-note').textContent = '';
      return;
    }

    var pnl = report.pnl;
    var grid = el('dl', 'export-figures');
    [
      ['Money in', formatMoney(pnl.revenue.total), 'is-in'],
      ['Money out', formatMoney(pnl.costs.total), 'is-out'],
      ['Net result', formatMoney(pnl.net, { showPlus: true }), pnl.net < 0 ? 'is-out' : 'is-in']
    ].forEach(function (row) {
      var wrap = el('div', 'export-figure ' + row[2]);
      wrap.appendChild(el('dt', null, row[0]));
      wrap.appendChild(el('dd', null, row[1]));
      grid.appendChild(wrap);
    });
    host.appendChild(grid);

    // a short table of the busiest days, so the user can sanity-check the PDF
    var sample = report.rows.slice(0, 3);
    if (sample.length) {
      var list = el('ul', 'export-sample');
      sample.forEach(function (row) {
        var li = el('li');
        li.appendChild(el('span', 'export-sample-date', row.dateLabel));
        li.appendChild(el('span', 'export-sample-net' + (row.net < 0 ? ' is-loss' : ''),
          formatMoney(row.net, { showPlus: true })));
        list.appendChild(li);
      });
      if (report.rows.length > sample.length) {
        var moreDays = report.rows.length - sample.length;
        list.appendChild(el('li', 'export-sample-more',
          T('+ ' + moreDays + ' more ' + (moreDays === 1 ? 'day' : 'days') + ' in the PDF')));
      }
      host.appendChild(list);
    }

    $('#btn-share-pdf').disabled = false;
    $('#export-note').textContent =
      'The PDF will list ' + report.dayCount +
      (report.dayCount === 1 ? ' day' : ' days') + ' with totals.';
  }

  /** Build the PDF bytes for the current range. */
  function buildPdfFor(range) {
    var report = C.rangeReport(state.entries, range.from, range.to);

    // quantities are summed across the range for the summary block
    var breakdown = { revenue: [], costs: [] };
    var revSplit = C.categorySplit(
      C.filterByRange(state.entries, range.from, range.to), 'revenue');
    var costSplit = C.categorySplit(
      C.filterByRange(state.entries, range.from, range.to), 'costs');

    revSplit.rows.forEach(function (r) {
      breakdown.revenue.push({ label: r.label, paise: r.paise });
    });
    costSplit.rows.forEach(function (r) {
      breakdown.costs.push({ label: r.label, paise: r.paise });
    });

    var rows = report.rows.map(function (r, i) {
      var copy = {};
      Object.keys(r).forEach(function (k) { copy[k] = r[k]; });
      copy.zebra = i % 2 === 1;
      return copy;
    });

    var husk = C.huskDetail(state.entries, range.from, range.to);

    var bytes = root0().RiceMillPdf.buildReport({
      millName: 'Madhina Rice Mill',
      title: 'Daily record and Profit & Loss',
      period: { label: report.label, from: range.from, to: range.to },
      days: rows,
      dayCount: report.dayCount,
      daysWorked: report.dayCount,
      avgNet: report.dayCount > 0
        ? Math.round(report.pnl.net / report.dayCount) : 0,
      pnl: report.pnl,
      totals: report.totals,
      husk: husk.isEmpty ? null : husk,
      breakdown: breakdown,
      generatedAt: prettyDate(C.todayIso())
    });

    return { bytes: bytes, report: report };
  }

  function root0() { return typeof globalThis !== 'undefined' ? globalThis : window; }

  /**
   * Hand a file to the phone's share sheet, or download it where that is not
   * supported. Returns a promise; a user cancelling the sheet is not an error.
   */
  async function shareOrDownload(blob, filename, title) {
    var file = null;
    try {
      file = new File([blob], filename, { type: blob.type });
    } catch (e) { file = null; }

    var nav = navigator;
    var canShareFiles = !!(file && nav.canShare && nav.canShare({ files: [file] }));

    if (canShareFiles && typeof nav.share === 'function') {
      await nav.share({ files: [file], title: title });
      toast('Shared');
      return 'shared';
    }

    downloadBlob(filename, blob);
    toast('Saved to downloads');
    return 'downloaded';
  }

  function pdfFilename(range) {
    var tag = range.from === range.to
      ? range.from
      : range.from + '_to_' + range.to;
    return 'Madhina-Rice-Mill_' + tag + '.pdf';
  }

  /**
   * Share the PDF. On a phone this opens the real share sheet (WhatsApp,
   * mail, Drive). Where file sharing is unavailable it falls back to a
   * download, and where even that fails, it says why rather than failing
   * silently.
   */
  async function sharePdf() {
    var range = exportRange();
    var button = $('#btn-share-pdf');
    var label = button.innerHTML;
    button.disabled = true;
    button.textContent = T('Preparing...');

    try {
      var built = buildPdfFor(range);

      if (built.report.isEmpty) {
        $('#export-error').textContent = T('There is nothing to share in that range.');
        return;
      }

      var blob = new Blob([built.bytes], { type: 'application/pdf' });
      var filename = pdfFilename(range);
      var file = null;
      try {
        file = new File([blob], filename, { type: 'application/pdf' });
      } catch (e) { file = null; }

      var nav = navigator;
      var canShareFiles = !!(file && nav.canShare && nav.canShare({ files: [file] }));

      if (canShareFiles && typeof nav.share === 'function') {
        await nav.share({
          files: [file],
          title: T('Madhina Rice Mill') + ' - ' + T(built.report.label),
          text: T(built.report.label) + ': ' + T('net') + ' ' + formatMoney(built.report.pnl.net)
        });
        toast('PDF shared');
        return;
      }

      // No share sheet: hand the file to the browser as a download.
      downloadBlob(filename, blob);
      toast('PDF saved to downloads');
    } catch (err) {
      // A user closing the share sheet is not an error worth shouting about.
      if (err && (err.name === 'AbortError' || err.name === 'NotAllowedError')) {
        return;
      }
      $('#export-error').textContent =
        T('Could not build the PDF') + ': ' + (err && err.message ? err.message : 'unknown error');
      if (typeof console !== 'undefined') console.error(err);
    } finally {
      button.disabled = false;
      button.innerHTML = label;
      translateTree(button);
    }
  }

  function downloadBlob(filename, blob) {
    var url = URL.createObjectURL(blob);
    var a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.rel = 'noopener';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    // revoke a little later so the download reliably starts on iOS
    setTimeout(function () { URL.revokeObjectURL(url); }, 2500);
  }

  /**
   * Build the PDF for one business line (or all three). Reuses the same
   * writer as every other report, so the alignment guarantees hold here too.
   */
  function buildLinePdf(lineKey) {
    var range = linesRange();
    var data = C.lineReports(state.entries, range.from, range.to);
    var mill = 'Madhina Rice Mill';

    function toPdfDays(line) {
      return line.days.map(function (r, i) {
        var copy = {};
        Object.keys(r).forEach(function (k) { copy[k] = r[k]; });
        copy.zebra = i % 2 === 1;
        return copy;
      });
    }

    if (lineKey === 'huskdetail') {
      var husk = C.huskDetail(state.entries, range.from, range.to);
      return {
        bytes: root0().RiceMillPdf.buildHuskReport({
          millName: mill,
          period: { label: husk.label, from: range.from, to: range.to },
          husk: husk,
          generatedAt: prettyDate(C.todayIso())
        }),
        label: 'Husk - ' + husk.label
      };
    }

    if (lineKey === 'all') {
      // a comparison sheet: each line as a summary block, then the total
      var rows = data.lines.map(function (line) {
        return {
          date: line.key,
          dateLabel: line.name,
          dateShort: line.name,
          sale: line.moneyIn,
          huskSell: line.moneyOut,
          oilcakeSell: 0,
          huskBuy: 0,
          expense: 0,
          net: line.net,
          zebra: false
        };
      });

      var revenue = { sale: data.total.moneyIn, huskSell: 0, oilcakeSell: 0,
                      total: data.total.moneyIn };
      var costs = { huskBuy: data.total.moneyOut, expense: data.expenses,
                    total: data.total.moneyOut + data.expenses };

      return {
        bytes: root0().RiceMillPdf.buildReport({
          millName: mill,
          title: 'Profit by line - Rice, Husk and Oil cake',
          period: { label: data.label, from: range.from, to: range.to },
          days: rows,
          dayCount: data.lines.reduce(function (a, l) { return a + l.dayCount; }, 0),
          pnl: { revenue: revenue, costs: costs,
                 net: revenue.total - costs.total, margin: null },
          totals: { huskSellQty: 0, huskBuyQty: 0, oilcakeSellQty: 0 },
          breakdown: {
            revenue: data.lines.map(function (l) {
              return { label: l.name + ' kept', paise: l.net };
            }),
            costs: Object.keys(data.expensesByType).map(function (k) {
              return { label: k, paise: data.expensesByType[k] };
            })
          },
          generatedAt: prettyDate(C.todayIso())
        }),
        label: data.label
      };
    }

    var line = data.lines.filter(function (l) { return l.key === lineKey; })[0];

    var lineRevenue = { sale: 0, huskSell: 0, oilcakeSell: 0, total: line.moneyIn };
    if (line.key === 'rice') lineRevenue.sale = line.moneyIn;
    else if (line.key === 'husk') lineRevenue.huskSell = line.moneyIn;
    else lineRevenue.oilcakeSell = line.moneyIn;

    var lineCosts = { huskBuy: line.moneyOut, expense: 0, total: line.moneyOut };
    var lineHusk = line.key === 'husk'
      ? C.huskDetail(state.entries, range.from, range.to) : null;

    return {
      bytes: root0().RiceMillPdf.buildReport({
        millName: mill,
        title: line.name + ' - profit and loss',
        period: { label: line.label, from: range.from, to: range.to },
        days: toPdfDays(line),
        dayCount: line.dayCount,
        pnl: {
          revenue: lineRevenue,
          costs: lineCosts,
          net: line.net,
          margin: line.margin
        },
        totals: line.quantity,
        husk: lineHusk && !lineHusk.isEmpty ? lineHusk : null,
        breakdown: {
          revenue: [{ label: line.name + ' sold', paise: line.moneyIn }],
          costs: line.moneyOut > 0
            ? [{ label: 'Husk bought', paise: line.moneyOut }]
            : []
        },
        generatedAt: prettyDate(C.todayIso())
      }),
      label: line.name + ' - ' + line.label
    };
  }

  async function shareLinePdf() {
    var range = linesRange();
    var data = C.lineReports(state.entries, range.from, range.to);

    if (state.linePick === 'huskdetail') {
      var huskCheck = huskOf(range);
      if (huskCheck.isEmpty) {
        toast('No husk bought or sold in ' + huskCheck.label, true);
        return;
      }
    } else if (data.total.count === 0) {
      toast('Nothing recorded in ' + data.label, true);
      return;
    }

    var button = $('#btn-line-pdf');
    var label = button.innerHTML;
    button.disabled = true;
    button.textContent = T('Preparing...');

    try {
      var built = buildLinePdf(state.linePick);
      var name = 'Madhina-Rice-Mill_' +
        (state.linePick === 'all' ? 'by-line' : state.linePick) + '_' +
        range.key + '.pdf';
      await shareOrDownload(new Blob([built.bytes], { type: 'application/pdf' }),
        name, T('Madhina Rice Mill') + ' - ' + T(built.label));
    } catch (err) {
      if (!err || (err.name !== 'AbortError' && err.name !== 'NotAllowedError')) {
        toast('Could not build the PDF', true);
        if (typeof console !== 'undefined') console.error(err);
      }
    } finally {
      button.disabled = false;
      button.innerHTML = label;
      translateTree(button);
    }
  }

  /** CSV for whatever dates are on the Share screen. */
  function exportRangeCsv() {
    var range = exportRange();
    var report = C.rangeReport(state.entries, range.from, range.to);

    if (report.isEmpty) {
      toast('No records in that range', true);
      return;
    }

    var lines = ['Date,Sales,Husk sold,Oil cake sold,Husk bought,Expenses,Net,' +
                 'Husk sold (kg),Husk bought (kg),Oil cake sold (kg)'];

    report.rows.forEach(function (r) {
      lines.push([
        r.date,
        (r.sale / 100).toFixed(2),
        (r.huskSell / 100).toFixed(2),
        (r.oilcakeSell / 100).toFixed(2),
        (r.huskBuy / 100).toFixed(2),
        (r.expense / 100).toFixed(2),
        (r.net / 100).toFixed(2),
        r.huskSellQty ? r.huskSellQty.toFixed(3) : '',
        r.huskBuyQty ? r.huskBuyQty.toFixed(3) : '',
        r.oilcakeSellQty ? r.oilcakeSellQty.toFixed(3) : ''
      ].join(','));
    });

    var p = report.pnl;
    lines.push([
      'TOTAL',
      (p.revenue.sale / 100).toFixed(2),
      (p.revenue.huskSell / 100).toFixed(2),
      (p.revenue.oilcakeSell / 100).toFixed(2),
      (p.costs.huskBuy / 100).toFixed(2),
      (p.costs.expense / 100).toFixed(2),
      (p.net / 100).toFixed(2),
      report.totals.huskSellQty.toFixed(3),
      report.totals.huskBuyQty.toFixed(3),
      report.totals.oilcakeSellQty.toFixed(3)
    ].join(','));

    download('Madhina-Rice-Mill_' + range.from + '_to_' + range.to + '.csv',
      lines.join('\r\n'), 'text/csv');
    toast('CSV downloaded');
  }

  /* ================================================================ *
   * Screens (Records / Stats / Month sheet + Share)
   * ================================================================ */

  function showScreen(name) {
    if (['ledger', 'stats', 'statement', 'lines', 'export'].indexOf(name) === -1) return;
    state.screen = name;

    $$('.screen').forEach(function (node) {
      var on = node.getAttribute('data-screen') === name;
      node.classList.toggle('is-active', on);
      node.hidden = !on;
    });

    $$('.screen-tab').forEach(function (tab) {
      var on = tab.getAttribute('data-screen') === name;
      tab.classList.toggle('is-active', on);
      tab.setAttribute('aria-selected', on ? 'true' : 'false');
    });

    if (name === 'stats') renderStats();
    if (name === 'statement') renderStatement();
    if (name === 'ledger') renderLedger();
    if (name === 'lines') renderLines();
    if (name === 'export') renderExport();

    // a fresh screen should start at the top, not mid-scroll. Guarded: some
    // embedded browsers (and test DOMs) do not implement scrolling.
    if (typeof window.scrollTo === 'function') {
      try { window.scrollTo(0, 0); } catch (e) { /* not scrollable */ }
    }
    applyLanguage();
  }

  /* ================================================================ *
   * Getting a new version onto the phone
   *
   * A deploy used to reach GitHub while the phone kept serving the old
   * files from cache, which reads exactly like "the push did not work".
   * This button is the escape hatch: it unregisters the service worker,
   * empties every cache and loads the page again from the network. Data
   * is never touched.
   * ================================================================ */

  function refreshApp() {
    var button = $('#btn-refresh-app');
    var label = button ? button.innerHTML : '';
    if (button) { button.disabled = true; button.textContent = T('Checking...'); }

    var done = function (message, isError) {
      toast(message, isError);
      if (button) { button.disabled = false; button.textContent = label; }
    };

    if (!('serviceWorker' in navigator)) {
      done('This browser cannot refresh the app itself - close and reopen it', true);
      return;
    }

    navigator.serviceWorker.getRegistrations()
      .then(function (regs) {
        return Promise.all(regs.map(function (r) { return r.unregister(); }));
      })
      .then(function () {
        return ('caches' in window) ? caches.keys() : [];
      })
      .then(function (keys) {
        return Promise.all(keys.map(function (k) { return caches.delete(k); }));
      })
      .then(function () {
        // data lives in localStorage, which is untouched by any of this
        done('Reloading the newest version...');
        setTimeout(function () { location.reload(); }, 700);
      })
      .catch(function (err) {
        done(T('Could not refresh') + ': ' + (err && err.message ? err.message : 'unknown'), true);
      });
  }

  /** Show which build this phone is actually running. */
  function renderAppVersion() {
    var node = $('#app-version');
    if (!node) return;
    var build = (typeof APP_BUILD !== 'undefined') ? APP_BUILD : 'unknown';
    node.textContent = T('Version ' + build);
  }

  function stepMonth(field, delta) {
    // keys are newest-first, so a later month is a LOWER index
    var keys = C.monthKeysUpTo(state.entries, C.todayIso());
    var i = keys.indexOf(state[field]);
    if (i === -1) i = 0;
    var next = keys[i - delta];
    if (!next) return;               // already at an end
    state[field] = next;

    if (field === 'ledgerMonth') renderLedger();
    else if (field === 'statsMonth') renderStats();
  }

  function init() {
    state.entries = loadEntries();
    state.lang = readPref(KEY_LANG) === 'ta' ? 'ta' : 'en';
    state.parentMode = readPref(KEY_PARENT) === '1';

    // Exposed for the test suite and for support: build exactly the PDF the
    // Share button would build, without touching the DOM.
    if (typeof window !== 'undefined') {
      window.RiceMillDebug = {
        buildPdfFor: buildPdfFor,
        exportRange: exportRange,
        sharePdf: sharePdf,
        filterEntries: filterEntries,
        buildLinePdf: buildLinePdf,
        huskOf: huskOf,
        linesRange: linesRange
      };
    }

    // Today's date chip uses the device clock, so the mill's day is correct.
    $('#today-date').textContent = prettyDate(C.todayIso());

    buildTypeGrid();
    buildExpenseChips();
    renderQuickGrid();

    // primary buttons
    addRippleTo($('#btn-add-today'));
    addRippleTo($('#fab'));
    $('#btn-add-today').addEventListener('click', function () { openModal('sale'); });
    $('#btn-show-all').addEventListener('click', function () {
      // The ledger holds every month, so jump to it rather than changing the
      // report period - the range must never decide what is visible.
      showScreen('ledger');
      var target = $('#entries-heading');
      if (target && target.scrollIntoView) {
        target.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }
    });
    $('#fab').addEventListener('click', function () { openModal('sale'); });

    $('#btn-export').addEventListener('click', exportCurrentCsv);
    $('#btn-settings').addEventListener('click', openSettings);

    // modal close
    $$('#modal [data-close]').forEach(function (n) {
      n.addEventListener('click', closeModal);
    });
    $$('#settings [data-close]').forEach(function (n) {
      n.addEventListener('click', closeSettings);
    });

    // form
    $('#entry-form').addEventListener('submit', handleSubmit);
    $('#btn-delete').addEventListener('click', handleDelete);

    // clear the error as soon as the user starts fixing the amount
    $('#input-amount').addEventListener('input', function () {
      if ($('#amount-error').textContent) clearAmountError();
    });

    // quantity/rate drive the amount live for husk entries
    $('#input-qty').addEventListener('input', function () {
      $('#qty-error').textContent = '';
      this.closest('.suffix-wrap').classList.remove('is-invalid');
      recalculateAmount();
    });
    $('#input-rate').addEventListener('input', function () {
      $('#rate-error').textContent = '';
      this.closest('.suffix-wrap').classList.remove('is-invalid');
      recalculateAmount();
    });

    // remember a typed custom name so it survives chip switching
    $('#input-custom-name').addEventListener('input', function () {
      state.draftCustomName = this.value;
    });

    // range tabs
    $$('.range-tab').forEach(function (tab) {
      tab.addEventListener('click', function () {
        setPreset(tab.getAttribute('data-range'));
      });
    });
    $('#range-from').addEventListener('change', applyCustomRange);
    $('#range-to').addEventListener('change', applyCustomRange);

    // monthly statement
    state.statementMonth = initialMonthKey();
    $('#btn-prev-month').addEventListener('click', function () { shiftStatementMonth(-1); });
    $('#btn-next-month').addEventListener('click', function () { shiftStatementMonth(1); });
    $('#month-select').addEventListener('change', function (evt) {
      state.statementMonth = evt.target.value;
      renderStatement();
    });
    $('#btn-print').addEventListener('click', printStatement);
    $('#btn-month-csv').addEventListener('click', exportMonthCsv);

    // settings actions
    $('#btn-refresh-app').addEventListener('click', refreshApp);
    renderAppVersion();
    $('#btn-backup').addEventListener('click', backup);

    // the backup reminder banner
    var nagDo = $('#backup-nag-do');
    if (nagDo) nagDo.addEventListener('click', backup);
    var nagLater = $('#backup-nag-later');
    if (nagLater) nagLater.addEventListener('click', snoozeBackupNag);
    $('#btn-export-all').addEventListener('click', exportAllCsv);
    $('#btn-wipe').addEventListener('click', wipeAll);
    $('#input-restore').addEventListener('change', function (evt) {
      var file = evt.target.files && evt.target.files[0];
      if (file) restore(file);
    });

    // Escape closes whichever sheet is open
    document.addEventListener('keydown', function (evt) {
      if (evt.key !== 'Escape') return;
      if (!$('#pin-modal').hidden) closePinModal();
      else if (!$('#day-modal').hidden) closeSheet('#day-modal');
      else if (!$('#modal').hidden) closeModal();
      else if (!$('#settings').hidden) closeSettings();
    });

    // Warn if the browser could not persist anything at all
    if (!storageAvailable) {
      setTimeout(function () {
        toast('Storage is blocked - take a backup after entering records', true);
      }, 1200);
    }

    // screens
    $$('.screen-tab').forEach(function (tab) {
      tab.addEventListener('click', function () {
        showScreen(tab.getAttribute('data-screen'));
      });
    });

    // records: search, quick filters and "show older"
    var searchInput = $('#search-input');
    searchInput.addEventListener('input', function () {
      state.search = this.value;
      $('#search-clear').hidden = !this.value;
      renderLedger();
    });
    $('#search-clear').addEventListener('click', function () {
      state.search = '';
      searchInput.value = '';
      this.hidden = true;
      renderLedger();
      searchInput.focus();
    });

    $$('#filter-row .filter-chip').forEach(function (chip) {
      chip.addEventListener('click', function () {
        state.filter = chip.getAttribute('data-filter');
        $$('#filter-row .filter-chip').forEach(function (c) {
          c.classList.toggle('is-active', c === chip);
        });
        renderLedger();
      });
    });

    $('#btn-load-more').addEventListener('click', function () {
      state.visibleMonths += 3;
      renderLedger();
    });

    // share screen
    $('#export-from').addEventListener('change', function () {
      state.exportFrom = this.value;
      state.exportPreset = null;
      renderExport();
    });
    $('#export-to').addEventListener('change', function () {
      state.exportTo = this.value;
      state.exportPreset = null;
      renderExport();
    });
    // business lines
    $('#btn-lines-prev').addEventListener('click', function () {
      stepLinesMonth(-1);
    });
    $('#btn-lines-next').addEventListener('click', function () {
      stepLinesMonth(1);
    });
    $('#lines-month-select').addEventListener('change', function (evt) {
      state.linesMonth = evt.target.value;
      renderLines();
    });
    $$('#lines-tabs .split-tab').forEach(function (tab) {
      tab.addEventListener('click', function () {
        state.linesView = tab.getAttribute('data-lines-view');
        renderLines();
      });
    });
    $$('#line-pick .filter-chip').forEach(function (chip) {
      chip.addEventListener('click', function () {
        state.linePick = chip.getAttribute('data-line');
        renderLines();
      });
    });
    $('#btn-line-pdf').addEventListener('click', shareLinePdf);

    // day detail sheet
    $$('#day-modal [data-close]').forEach(function (n) {
      n.addEventListener('click', function () { closeSheet('#day-modal'); });
    });
    $('#btn-day-prev').addEventListener('click', function () { stepDay(-1); });
    $('#btn-day-next').addEventListener('click', function () { stepDay(1); });
    $('#btn-day-pdf').addEventListener('click', shareOpenDay);

    // share the month currently shown on the Sheet
    var shareMonthBtn = $('#btn-share-month');
    if (shareMonthBtn) shareMonthBtn.addEventListener('click', shareStatementMonth);

    $$('#export-presets .filter-chip').forEach(function (chip) {
      chip.addEventListener('click', function () {
        var key = chip.getAttribute('data-export-range');
        var range = exportPresetRange(key);
        setExportRange(range.from, range.to, key);
      });
    });
    $('#btn-share-pdf').addEventListener('click', sharePdf);
    $('#btn-export-range-csv').addEventListener('click', exportRangeCsv);

    // stats month switcher and side picker
    $('#btn-stats-prev').addEventListener('click', function () { stepMonth('statsMonth', -1); });
    $('#btn-stats-next').addEventListener('click', function () { stepMonth('statsMonth', 1); });
    $('#stats-month-select').addEventListener('change', function (evt) {
      state.statsMonth = evt.target.value;
      renderStats();
    });
    $$('.split-tab').forEach(function (tab) {
      tab.addEventListener('click', function () {
        state.statsSide = tab.getAttribute('data-split');
        renderStats();
      });
    });

    // animated vector icons on the screen tabs and the search box
    var searchIc = $('.search-icon');
    if (searchIc) searchIc.innerHTML = ICONS.search;
    $$('.screen-tab').forEach(function (tab) {
      var ic = tab.querySelector('.screen-tab-icon');
      var svg = iconSvg(tab.getAttribute('data-screen'));
      if (ic && svg) ic.innerHTML = svg;
    });

    // language, Parents Mode and its exit PIN
    $('#btn-lang').addEventListener('click', function () {
      setLanguage(state.lang === 'ta' ? 'en' : 'ta');
    });
    $$('#lang-picker .seg-btn').forEach(function (b) {
      b.addEventListener('click', function () { setLanguage(b.getAttribute('data-lang')); });
    });
    $('#btn-parent').addEventListener('click', function () {
      if (state.parentMode) requestExitParentsMode(); else enterParentsMode();
    });
    $('#btn-parent-exit').addEventListener('click', requestExitParentsMode);
    $('#btn-parent-mode').addEventListener('click', enterParentsMode);
    $('#btn-save-pin').addEventListener('click', savePin);
    $$('#pin-modal [data-close-pin]').forEach(function (n) {
      n.addEventListener('click', closePinModal);
    });
    $('#pin-form').addEventListener('submit', submitPin);

    // Register the service worker so the app opens without internet.
    // Needs https (or localhost); silently skipped on file:// .
    if ('serviceWorker' in navigator && location.protocol !== 'file:') {
      window.addEventListener('load', function () {
        navigator.serviceWorker.register('sw.js').catch(function (err) {
          console.warn('Offline mode unavailable', err);
        });
      });
    }

    refresh();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
