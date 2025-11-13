const express = require('express');
const multer = require('multer');
const path = require('path');
const fs = require('fs');
const cors = require('cors');
const moment = require('moment');

const database = require('./database');
const parser = require('./parser');
const converter = require('./converter');

const app = express();
const PORT = process.env.PORT || 3000;

// Middleware
app.use(cors());
app.use(express.json());
app.use(express.static('public'));

// Создаем папки если их нет
const folders = ['uploads', 'logs', 'database', 'converted', 'converted/csv', 'converted/journal', 'uploads/csv'];
folders.forEach(folder => {
    if (!fs.existsSync(folder)) {
        fs.mkdirSync(folder, { recursive: true });
    }
});

// Настройка multer для загрузки файлов
const storage = multer.diskStorage({
    destination: function (req, file, cb) {
        if (file.fieldname === 'csvFile') {
            cb(null, 'uploads/csv/');
        } else {
            cb(null, 'uploads/');
        }
    },
    filename: function (req, file, cb) {
        const uniqueSuffix = Date.now() + '-' + Math.round(Math.random() * 1E9);
        if (file.fieldname === 'csvFile') {
            cb(null, file.originalname);
        } else {
            cb(null, 'schedule-' + uniqueSuffix + path.extname(file.originalname));
        }
    }
});

const upload = multer({ 
    storage: storage,
    fileFilter: function (req, file, cb) {
        if (file.fieldname === 'csvFile') {
            if (file.originalname.endsWith('.csv')) {
                cb(null, true);
            } else {
                cb(new Error('Разрешены только CSV файлы'), false);
            }
        } else {
            const allowedTypes = [
                'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
                'application/vnd.ms-excel'
            ];
            
            if (allowedTypes.includes(file.mimetype) || 
                file.originalname.endsWith('.xlsx') || 
                file.originalname.endsWith('.xls')) {
                cb(null, true);
            } else {
                cb(new Error('Разрешены только Excel файлы (.xlsx, .xls)'), false);
            }
        }
    },
    limits: {
        fileSize: 10 * 1024 * 1024
    }
});

// Логирование
function log(message, type = 'INFO') {
    const timestamp = moment().format('YYYY-MM-DD HH:mm:ss');
    const logMessage = `[${timestamp}] ${type}: ${message}\n`;
    
    console.log(logMessage.trim());
    
    const logFile = path.join('logs', `schedule-${moment().format('YYYY-MM-DD')}.log`);
    fs.appendFileSync(logFile, logMessage);
}

// Инициализация базы данных
database.initialize();

// Маршрут для конвертации Excel в CSV
app.post('/convert-excel', upload.single('excelFile'), async (req, res) => {
    try {
        if (!req.file) {
            return res.status(400).json({ error: 'Файл не был загружен' });
        }

        const { mondayDate } = req.body;
        if (!mondayDate) {
            return res.status(400).json({ error: 'Дата понедельника обязательна' });
        }

        const date = moment(mondayDate, 'YYYY-MM-DD', true);
        if (!date.isValid()) {
            return res.status(400).json({ error: 'Неверный формат даты. Используйте YYYY-MM-DD' });
        }

        log(`📤 Загружен Excel файл: ${req.file.originalname} для недели с ${mondayDate}`);

        const conversionResult = await converter.convertExcelToCSV(
            req.file.path, 
            mondayDate, 
            req.file.originalname
        );

        if (fs.existsSync(req.file.path)) {
            fs.unlinkSync(req.file.path);
        }

        res.json({
            message: 'Excel файл успешно сконвертирован в CSV',
            conversionId: conversionResult.conversionId,
            mondayDate: mondayDate,
            files: conversionResult.journal.sheets.map(sheet => ({
                dayOfWeek: sheet.dayOfWeek,
                russianDay: converter.reverseDaysMapping[sheet.dayOfWeek],
                dayDate: sheet.dayDate,
                fileName: sheet.csvFile,
                filePath: sheet.csvPath,
                rows: sheet.rows
            })),
            downloadLink: `/download-csv/${conversionResult.conversionId}`
        });

    } catch (error) {
        log(`❌ Ошибка конвертации: ${error.message}`, 'ERROR');
        
        if (req.file && fs.existsSync(req.file.path)) {
            fs.unlinkSync(req.file.path);
        }
        
        res.status(500).json({ error: error.message });
    }
});

// Маршрут для загрузки CSV файлов в базу
app.post('/upload-csv', upload.single('csvFile'), async (req, res) => {
    try {
        if (!req.file) {
            return res.status(400).json({ error: 'CSV файл не был загружен' });
        }

        log(`📤 Загружен CSV файл: ${req.file.originalname}`);

        const dayInfo = parser.parseDayInfoFromFilename(req.file.originalname);
        
        log(`📅 Определен день: ${converter.reverseDaysMapping[dayInfo.dayOfWeek]}, дата: ${dayInfo.dayDate}, понедельник: ${dayInfo.mondayDate}`);

        const scheduleData = parser.parseCSVFile(req.file.path, dayInfo.dayOfWeek, dayInfo.dayDate);

        const preview = scheduleData.slice(0, 10);

        res.json({
            message: 'CSV файл успешно распарсен',
            fileInfo: {
                fileName: req.file.originalname,
                dayOfWeek: dayInfo.dayOfWeek,
                russianDay: converter.reverseDaysMapping[dayInfo.dayOfWeek],
                dayDate: dayInfo.dayDate,
                mondayDate: dayInfo.mondayDate,
                totalRecords: scheduleData.length
            },
            preview: preview,
            confirmRequired: true,
            scheduleData: scheduleData
        });

    } catch (error) {
        log(`❌ Ошибка загрузки CSV: ${error.message}`, 'ERROR');
        
        if (req.file && fs.existsSync(req.file.path)) {
            fs.unlinkSync(req.file.path);
        }
        
        res.status(500).json({ error: error.message });
    }
});

// Маршрут для подтверждения и сохранения данных в базу
app.post('/confirm-upload', async (req, res) => {
    try {
        const { scheduleData, mondayDate } = req.body;

        if (!scheduleData || !mondayDate) {
            return res.status(400).json({ error: 'Отсутствуют данные для сохранения' });
        }

        log(`💾 Подтверждена загрузка данных для недели с ${mondayDate}, записей: ${scheduleData.length}`);

        const saveResult = await database.saveScheduleToDatabase(scheduleData, mondayDate);

        res.json({
            message: 'Данные успешно сохранены в базу',
            statistics: {
                totalRecords: saveResult.inserted,
                errors: saveResult.errors,
                mondayDate: mondayDate
            }
        });

    } catch (error) {
        log(`❌ Ошибка сохранения данных: ${error.message}`, 'ERROR');
        res.status(500).json({ error: error.message });
    }
});

// Маршрут для скачивания CSV файлов
app.get('/download-csv/:conversionId', (req, res) => {
    try {
        const conversionDir = path.join('converted', 'csv', req.params.conversionId);
        
        if (!fs.existsSync(conversionDir)) {
            return res.status(404).json({ error: 'Папка с CSV файлами не найдена' });
        }

        const archiver = require('archiver');
        const archive = archiver('zip', {
            zlib: { level: 9 }
        });

        res.attachment(`schedule-csv-${req.params.conversionId}.zip`);

        archive.pipe(res);

        const files = fs.readdirSync(conversionDir);
        files.forEach(file => {
            if (file.endsWith('.csv')) {
                archive.file(path.join(conversionDir, file), { name: file });
            }
        });

        archive.finalize();

    } catch (error) {
        log(`❌ Ошибка скачивания CSV: ${error.message}`, 'ERROR');
        res.status(500).json({ error: error.message });
    }
});

// Маршрут для просмотра журналов конвертации
app.get('/conversion-journals', (req, res) => {
    try {
        const journalDir = path.join('converted', 'journal');
        const journals = [];

        if (fs.existsSync(journalDir)) {
            const files = fs.readdirSync(journalDir)
                .filter(file => file.endsWith('.json'))
                .sort()
                .reverse();

            files.forEach(file => {
                const filePath = path.join(journalDir, file);
                const journalData = JSON.parse(fs.readFileSync(filePath, 'utf8'));
                journals.push({
                    id: file.replace('conversion-', '').replace('.json', ''),
                    file: file,
                    originalFile: journalData.originalFile,
                    mondayDate: journalData.mondayDate,
                    conversionDate: journalData.conversionDate,
                    sheets: journalData.sheets.length,
                    status: journalData.status
                });
            });
        }

        res.json(journals);
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
});

// Маршрут для просмотра деталей конвертации
app.get('/conversion-journal/:id', (req, res) => {
    try {
        const journalPath = path.join('converted', 'journal', `conversion-${req.params.id}.json`);
        
        if (!fs.existsSync(journalPath)) {
            return res.status(404).json({ error: 'Журнал не найден' });
        }

        const journalData = JSON.parse(fs.readFileSync(journalPath, 'utf8'));
        res.json(journalData);
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
});

// Маршрут для получения списка доступных недель
app.get('/weeks', (req, res) => {
    database.getWeeks((err, weeks) => {
        if (err) {
            return res.status(500).json({ error: err.message });
        }
        res.json(weeks);
    });
});

// Маршрут для получения фильтров
app.get('/filters', (req, res) => {
    const { mondayDate } = req.query;
    
    database.getFilters(mondayDate, (err, filters) => {
        if (err) {
            return res.status(500).json({ error: err.message });
        }
        res.json(filters);
    });
});

// Маршрут для получения расписания с фильтрацией
app.get('/schedule', (req, res) => {
    const { mondayDate, day, class: classFilter, teacher, subject, lesson } = req.query;
    
    if (!mondayDate) {
        return res.status(400).json({ error: 'Дата понедельника обязательна' });
    }
    
    database.getSchedule(mondayDate, { day, class: classFilter, teacher, subject, lesson }, (err, result) => {
        if (err) {
            return res.status(500).json({ error: err.message });
        }
        res.json(result);
    });
});

// Маршрут для удаления недели
app.delete('/week/:mondayDate', (req, res) => {
    const { mondayDate } = req.params;
    
    database.deleteWeek(mondayDate, (err, result) => {
        if (err) {
            return res.status(500).json({ error: err.message });
        }
        res.json(result);
    });
});

// Маршрут для получения статистики
app.get('/stats', (req, res) => {
    database.getStats((err, stats) => {
        if (err) {
            return res.status(500).json({ error: err.message });
        }
        res.json(stats);
    });
});

// Обработка ошибок Multer
app.use((error, req, res, next) => {
    if (error instanceof multer.MulterError) {
        if (error.code === 'LIMIT_FILE_SIZE') {
            return res.status(400).json({ error: 'Размер файла слишком большой. Максимум 10MB.' });
        }
    }
    res.status(500).json({ error: error.message });
});

// Запуск сервера
app.listen(PORT, () => {
    log(`🚀 Сервер запущен на порту ${PORT}`);
    log(`📊 Откройте http://localhost:${PORT} в браузере`);
    log(`📁 Структура папок:`);
    log(`   📂 uploads/ - загруженные Excel файлы`);
    log(`   📂 uploads/csv/ - загруженные CSV файлы`);
    log(`   📂 converted/csv/ - сконвертированные CSV файлы`);
    log(`   📂 converted/journal/ - журналы конвертации`);
    log(`   📂 database/ - база данных SQLite`);
    log(`   📂 logs/ - логи работы`);
});

// Обработка graceful shutdown
process.on('SIGINT', () => {
    log('Завершение работы сервера...');
    database.close((err) => {
        if (err) {
            console.error('Ошибка закрытия БД:', err.message);
        } else {
            console.log('✅ Соединение с БД закрыто');
        }
        process.exit(0);
    });
});

module.exports = app;