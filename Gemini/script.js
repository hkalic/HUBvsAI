// This script is deferred, so it runs after the HTML is parsed.
// The barcode_library.js is loaded before this, so PDF417 is defined.

const formFieldIDs = [
    'payerName', 'payerAddress', 'payerCity',
    'recipientName', 'recipientAddress', 'recipientCity',
    'amount', 'recipientIBAN', 'model', 'referenceNumber',
    'purposeCode', 'description'
];

let currentLang = 'hr'; 

function getFieldValue(id) {
    return document.getElementById(id).value;
}

const loadJsonBtn = document.getElementById('loadJsonBtn');
const saveJsonBtn = document.getElementById('saveJsonBtn');
const saveTxtBtn = document.getElementById('saveTxtBtn');
const clearBtn = document.getElementById('clearBtn');
const generateBtn = document.getElementById('generateBtn');
const saveBtn = document.getElementById('saveBtn');
const jsonFileInput = document.getElementById('jsonFileInput');
const barcodeResult = document.getElementById('barcodeResult');
const barcodeCanvas = document.getElementById('barcodeCanvas');
const copyFeedback = document.getElementById('copyFeedback');
const langHrBtn = document.getElementById('lang-hr');
const langEnBtn = document.getElementById('lang-en');
const descriptionTextarea = document.getElementById('description');

function setLanguage(lang) {
    if (!translations[lang]) return;
    currentLang = lang;
    localStorage.setItem('language', lang); 
    document.documentElement.lang = lang;
    document.querySelectorAll('[data-translate-key]').forEach(el => {
        const key = el.getAttribute('data-translate-key');
        el.innerText = translations[lang][key] || el.innerText;
    });
    document.querySelectorAll('[data-translate-key-placeholder], [data-translate-key-title]').forEach(el => {
        const placeholderKey = el.getAttribute('data-translate-key-placeholder');
        const titleKey = el.getAttribute('data-translate-key-title');
        if (placeholderKey && translations[lang][placeholderKey]) el.placeholder = translations[lang][placeholderKey];
        if (titleKey && translations[lang][titleKey]) el.title = translations[lang][titleKey];
    });
    document.title = translations[lang].pageTitle;
    document.getElementById('lang-hr').classList.toggle('active', lang === 'hr');
    document.getElementById('lang-en').classList.toggle('active', lang === 'en');
}

setLanguage(localStorage.getItem('language') || 'hr');

// --- EVENT LISTENERS INITIALIZATION ---
langHrBtn.addEventListener('click', () => setLanguage('hr'));
langEnBtn.addEventListener('click', () => setLanguage('en'));
loadJsonBtn.addEventListener('click', () => { jsonFileInput.click(); });
clearBtn.addEventListener('click', clearForm);
saveJsonBtn.addEventListener('click', saveToJson);
saveTxtBtn.addEventListener('click', saveToText);
generateBtn.addEventListener('click', generateBarcode);
saveBtn.addEventListener('click', saveBarcodeImage);
jsonFileInput.addEventListener('change', loadFromJson);
barcodeCanvas.addEventListener('click', copyBarcodeToClipboard);
descriptionTextarea.addEventListener('input', enforceDescriptionConstraints);

// --- DATA & FORM FUNCTIONS ---
function clearForm() {
    formFieldIDs.forEach(id => { document.getElementById(id).value = ''; });
    barcodeResult.style.display = 'none';
    saveBtn.disabled = true;
}

function saveToJson() {
    const data = {};
    formFieldIDs.forEach(id => { data[id] = getFieldValue(id); });
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
    const fileName = `data_${getSanitizedPayerName() || 'payment'}.json`;
    triggerDownload(blob, fileName);
}

function loadFromJson(event) {
    const file = event.target.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = e => {
        try {
            const data = JSON.parse(e.target.result);
            formFieldIDs.forEach(id => {
                if (data[id] !== undefined) document.getElementById(id).value = data[id];
            });
        } catch (error) {
            alert(translations[currentLang].jsonError);
            console.error("JSON Parsing Error:", error);
        }
    };
    reader.readAsText(file);
    event.target.value = '';
}

function saveToText() {
    const barcodeData = buildBarcodeDataString();
    if (!barcodeData) return; 

    const blob = new Blob([barcodeData], { type: 'text/plain;charset=utf-8;' });
    const fileName = `barcode_data_${getSanitizedPayerName() || 'payment'}.txt`;
    triggerDownload(blob, fileName);
}

function buildBarcodeDataString() {
    const requiredFields = ['payerName', 'payerAddress', 'payerCity', 'recipientName', 'recipientAddress', 'recipientCity', 'amount', 'recipientIBAN'];
    if (requiredFields.some(id => !getFieldValue(id))) {
        alert(translations[currentLang].validationError);
        return null; 
    }
    let amount = getFieldValue('amount').replace(',', '').padStart(15, '0');
    const descriptionForBarcode = getFieldValue('description').replace(/\r\n|\r|\n/g, ' ').substring(0, 35);
    const barcodeDataArray = [
        'HRVHUB30','EUR',amount,
        getFieldValue('payerName'),getFieldValue('payerAddress'),getFieldValue('payerCity'),
        getFieldValue('recipientName'),getFieldValue('recipientAddress'),getFieldValue('recipientCity'),
        getFieldValue('recipientIBAN'),getFieldValue('model'),getFieldValue('referenceNumber'),
        getFieldValue('purposeCode'),descriptionForBarcode, ''
    ];
    return barcodeDataArray.join('\n');
}

// --- BARCODE FUNCTIONS ---
function generateBarcode() {
    const barcodeData = buildBarcodeDataString();
    if (!barcodeData) return;

    // 1. Generate the barcode structure
    PDF417.init(barcodeData);
    const barcode = PDF417.getBarcode();
    
    if (!barcode || !barcode.b) {
        console.error("Barcode generation failed.");
        alert("Error: Could not generate a valid barcode with the provided data.");
        return;
    }
    
    // --- THE DEFINITIVE DRAWING FIX ---
    
    // 2. Calculate total number of modules (bars and spaces) in a row.
    const totalModules = barcode.b[0].reduce((sum, module) => sum + module[1], 0);

    // 3. Define dimensions based on HUB-3A aspect ratio (76mm x 26mm).
    const targetAspectRatio = 26 / 76; 
    const finalWidth = 456; // A good multiple of 76 for sharp rendering
    const finalHeight = Math.round(finalWidth * targetAspectRatio); // ~156px
    
    // 4. Calculate the precise width of one module and height of one row.
    const moduleWidth = finalWidth / totalModules;
    const rowHeight = finalHeight / barcode.num_rows;

    const canvas = barcodeCanvas;
    const ctx = canvas.getContext('2d');

    // 5. Set the canvas size to the calculated final dimensions.
    canvas.width = finalWidth;
    canvas.height = finalHeight;

    // 6. Fill the canvas with a solid white background.
    ctx.fillStyle = 'white';
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    // 7. Draw the barcode by iterating through the matrix with correct dimensions.
    ctx.fillStyle = 'black';
    let y = 0;
    for (const row of barcode.b) {
        let x = 0;
        for (const module of row) { // module = [color, width_in_modules]
            if (module[0] === 1) { // 1 means it's a black bar
                ctx.fillRect(x, y, module[1] * moduleWidth, rowHeight);
            }
            x += module[1] * moduleWidth;
        }
        y += rowHeight;
    }

    barcodeResult.style.display = 'block';
    saveBtn.disabled = false;
}

function saveBarcodeImage() {
    const fileName = `barcode_${getSanitizedPayerName() || 'payment'}.png`;
    const anchor = document.createElement('a');
    anchor.href = barcodeCanvas.toDataURL('image/png');
    anchor.download = fileName;
    triggerDownload(anchor);
}

function copyBarcodeToClipboard() {
    if (!navigator.clipboard || !navigator.clipboard.write) {
        console.error('Clipboard API not available.');
        return;
    }
    barcodeCanvas.toBlob(blob => {
        const item = new ClipboardItem({ 'image/png': blob });
        navigator.clipboard.write([item]).then(() => {
            copyFeedback.innerText = translations[currentLang].copySuccessFeedback;
            copyFeedback.classList.add('show');
            setTimeout(() => { copyFeedback.classList.remove('show'); }, 2000);
        }).catch(err => { console.error('Failed to copy image:', err); });
    }, 'image/png');
}

// --- UTILITY FUNCTIONS ---
function enforceDescriptionConstraints() {
    const maxLines = 4;
    const maxCharsPerLine = 35;
    let lines = this.value.split('\n');
    lines = lines.map(line => line.substring(0, maxCharsPerLine));
    if (lines.length > maxLines) lines = lines.slice(0, maxLines);
    const newValue = lines.join('\n');
    if (this.value !== newValue) this.value = newValue;
}

function getSanitizedPayerName() {
    const payerName = getFieldValue('payerName');
    return payerName.trim().replace(/\s+/g, '_').replace(/[^\p{L}\p{N}_]/gu, '');
}

function triggerDownload(blobOrAnchor, fileName) {
    let link = blobOrAnchor;
    if (blobOrAnchor instanceof Blob) {
        link = document.createElement("a");
        link.href = URL.createObjectURL(blobOrAnchor);
        link.download = fileName;
    }
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
}