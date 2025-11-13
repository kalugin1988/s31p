const XLSX = require('xlsx');
const fs = require('fs');
const path = require('path');
const moment = require('moment');

// Маппинг русских названий дней на английские
const daysMapping = {
    'ПН': 'monday',
    'ВТ': 'tuesday', 
    'СР': 'wednesday',
    'ЧТ': 'thursday',
    'ПТ': 'friday',
    'СБ': 'saturday'
};

// Обратное маппинг для отображения
const reverseDaysMapping = {
    'monday': 'понедельник',
    'tuesday': 'вторник',
    'wednesday': 'среда',
    'thursday': 'четверг',
    'friday': 'пятница',
    'saturday': 'суббота'
};

// Функция для вычисления даты дня недели
function calculateDayDate(mondayDate, dayOfWeek) {
    const dayIndex = {
        'monday': 0,
        'tuesday': 1,
        'wednesday': 2,
        'thursday': 3,
        'friday': 4,
        'saturday': 5
    };
    
    const date = moment(mondayDate, 'YYYY-MM-DD');
    return date.add(dayIndex[dayOfWeek] || 0, 'days').format('YYYY-MM-DD');
}

// Функция конвертации Excel в CSV
async function convertExcelToCSV(filePath, mondayDate, originalFileName) {
    try {
        console.log(`🔄 Начинаем конвертацию Excel в CSV для недели с ${mondayDate}`);
        
        const workbook = XLSX.readFile(filePath);
        const conversionJournal = {
            originalFile: originalFileName,
            mondayDate: mondayDate,
            conversionDate: moment().format('YYYY-MM-DD HH:mm:ss'),
            sheets: [],
            totalSheets: workbook.SheetNames.length,
            status: 'in_progress'
        };

        console.log(`📋 Найдено листов в Excel: ${workbook.SheetNames.join(', ')}`);

        const conversionId = moment().format('YYYYMMDD-HHmmss');
        const conversionDir = path.join('converted', 'csv', conversionId);
        fs.mkdirSync(conversionDir, { recursive: true });

        for (const sheetName of workbook.SheetNames) {
            console.log(`📄 Конвертируем лист: ${sheetName}`);
            
            const worksheet = workbook.Sheets[sheetName];
            const csvData = XLSX.utils.sheet_to_csv(worksheet, { 
                FS: ',',
                RS: '\n',
                strip: false,
                blankrows: false
            });

            const russianDay = sheetName.toUpperCase();
            const dayOfWeek = daysMapping[russianDay] || sheetName.toLowerCase();
            
            if (!daysMapping[russianDay]) {
                console.log(`⚠️ Неизвестный день недели: ${sheetName}`, 'WARNING');
            }

            const dayDate = calculateDayDate(mondayDate, dayOfWeek);
            
            const csvFileName = `${dayOfWeek}_${dayDate}.csv`;
            const csvFilePath = path.join(conversionDir, csvFileName);
            fs.writeFileSync(csvFilePath, csvData, 'utf8');

            const sheetInfo = {
                sheetName: sheetName,
                russianDay: russianDay,
                dayOfWeek: dayOfWeek,
                dayDate: dayDate,
                csvFile: csvFileName,
                csvPath: csvFilePath,
                fileSize: fs.statSync(csvFilePath).size,
                rows: csvData.split('\n').length
            };

            conversionJournal.sheets.push(sheetInfo);
            
            console.log(`✅ Лист "${sheetName}" -> ${csvFileName} (${sheetInfo.rows} строк)`);
        }

        conversionJournal.status = 'completed';
        const journalPath = path.join('converted', 'journal', `conversion-${conversionId}.json`);
        fs.writeFileSync(journalPath, JSON.stringify(conversionJournal, null, 2), 'utf8');

        console.log(`📊 Конвертация завершена! Создано ${conversionJournal.sheets.length} CSV файлов`);
        console.log(`📁 Папка с CSV: ${conversionDir}`);
        console.log(`📓 Журнал: ${journalPath}`);

        return {
            conversionId: conversionId,
            conversionDir: conversionDir,
            journal: conversionJournal
        };

    } catch (error) {
        console.log(`❌ Ошибка конвертации: ${error.message}`, 'ERROR');
        throw new Error(`Ошибка конвертации Excel в CSV: ${error.message}`);
    }
}

module.exports = {
    convertExcelToCSV,
    daysMapping,
    reverseDaysMapping,
    calculateDayDate
};