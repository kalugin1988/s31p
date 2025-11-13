const fs = require('fs');
const path = require('path');
const moment = require('moment');

// Обратное маппинг для отображения
const reverseDaysMapping = {
    'monday': 'понедельник',
    'tuesday': 'вторник',
    'wednesday': 'среда',
    'thursday': 'четверг',
    'friday': 'пятница',
    'saturday': 'суббота'
};

// Функция для определения дня недели и даты из имени файла
function parseDayInfoFromFilename(filename) {
    const match = filename.match(/^([a-z]+)_(\d{4}-\d{2}-\d{2})\.csv$/i);
    
    if (match) {
        const dayOfWeek = match[1].toLowerCase();
        const dayDate = match[2];
        
        if (Object.keys(reverseDaysMapping).includes(dayOfWeek)) {
            return {
                dayOfWeek: dayOfWeek,
                dayDate: dayDate,
                mondayDate: moment(dayDate).startOf('isoWeek').format('YYYY-MM-DD')
            };
        }
    }
    
    throw new Error(`Неверный формат имени файла: ${filename}. Ожидается: day_week_YYYY-MM-DD.csv`);
}

// Вспомогательные функции для парсинга CSV
function findClassRow(cells) {
    const classes = [];
    
    for (let i = 0; i < cells.length; i++) {
        const cell = cells[i];
        if (cell && cell.match(/^\d+[а-яА-Яa-zA-Z]$/)) {
            classes.push({
                class: cell,
                index: i
            });
        }
    }

    if (classes.length > 0) {
        classes.sort((a, b) => a.index - b.index);
        
        const classGroups = classes.map(c => c.class);
        
        console.log(`🔍 Структура классов определена: ${classGroups.join(', ')}`);
        
        return {
            found: true,
            classes: classGroups,
            positions: classes
        };
    }

    return { found: false, classes: [], positions: [] };
}

function isLessonRow(cells) {
    if (!cells[0]) return false;
    
    const lessonNum = parseInt(cells[0]);
    return !isNaN(lessonNum) && lessonNum > 0 && lessonNum < 10;
}

function shouldSkipLesson(lessonText) {
    if (!lessonText || lessonText.trim() === '') return true;
    
    const skipPatterns = [
        'к уроку',
        'ко уроку',
        'утверждаю',
        'директор',
        'расписание',
        'смена',
        'школа',
        'приказ',
        'к\\s*\\d+\\s*уроку',
        'ко\\s*\\d+\\s*уроку'
    ];
    
    const lowerText = lessonText.toLowerCase();
    
    if (skipPatterns.some(pattern => {
        if (pattern.includes('\\')) {
            const regex = new RegExp(pattern, 'i');
            return regex.test(lessonText);
        } else {
            return lowerText.includes(pattern);
        }
    })) {
        return true;
    }
    
    if (/^\d+$/.test(lessonText.trim())) {
        return true;
    }
    
    return false;
}

function parseLessonText(lessonText) {
    const cleanText = lessonText.replace(/\s+/g, ' ').trim();
    
    const match = cleanText.match(/^(.+?)\s*\(([^)]+)\)$/);
    
    if (match) {
        return {
            subject: match[1].trim(),
            teacher: match[2].trim()
        };
    } else {
        const teacherMatch = cleanText.match(/^(.+?)\s+([А-Я][а-я]+\.? [А-Я]\.? [А-Я]\.?)$/);
        if (teacherMatch) {
            return {
                subject: teacherMatch[1].trim(),
                teacher: teacherMatch[2].trim()
            };
        }
        
        return {
            subject: cleanText,
            teacher: ''
        };
    }
}

function splitTeachers(teacherText, classroomText) {
    const groups = [];
    
    if (!teacherText) {
        return [{ teacher: '', classroom: classroomText || '' }];
    }

    const teachers = teacherText.split('/').map(t => t.trim()).filter(t => t);
    const classrooms = classroomText ? 
        classroomText.split('/').map(c => c.trim()).filter(c => c) : 
        [];

    if (teachers.length === 0) {
        return [{ teacher: '', classroom: classroomText || '' }];
    }

    teachers.forEach((teacher, index) => {
        let classroom = '';
        
        if (classrooms.length > 0) {
            classroom = classrooms[index] || classrooms[0] || '';
        } else {
            classroom = classroomText || '';
        }
        
        groups.push({
            teacher: teacher,
            classroom: classroom
        });
    });

    return groups;
}

function isNewClassGroup(cells) {
    const newGroupIndicators = ['8', '9', '10', '11', '5', '6', '7'];
    
    if (cells[0] && newGroupIndicators.some(indicator => 
        cells[0].includes(indicator) && !cells[0].match(/^\d+[а-я]$/)
    )) {
        return true;
    }
    
    return cells.some(cell => 
        cell && 
        newGroupIndicators.some(indicator => 
            cell.includes(indicator) && !cell.match(/^\d+[а-я]$/)
        )
    );
}

// Функция парсинга CSV файла
function parseCSVFile(csvFilePath, dayOfWeek, dayDate) {
    try {
        console.log(`🔍 Парсим CSV файл: ${path.basename(csvFilePath)} (${dayOfWeek}, ${dayDate})`);
        
        const csvContent = fs.readFileSync(csvFilePath, 'utf8');
        const lines = csvContent.split('\n').filter(line => line.trim());
        
        console.log(`📝 CSV файл содержит ${lines.length} строк`);

        // Отладочное логирование первых строк
        console.log(`🔍 Первые 5 строк файла:`);
        for (let i = 0; i < Math.min(5, lines.length); i++) {
            const cells = lines[i].split(',').map(cell => cell.trim());
            console.log(`   Строка ${i}: [${cells.join(' | ')}]`);
        }

        const scheduleData = [];
        let currentClasses = [];
        let classStructure = [];

        for (let i = 0; i < lines.length; i++) {
            const line = lines[i];
            const cells = line.split(',').map(cell => cell.trim());
            
            const classRow = findClassRow(cells);
            if (classRow.found) {
                currentClasses = classRow.classes;
                classStructure = classRow.positions;
                console.log(`🏫 Найдены классы: ${currentClasses.join(', ')}`);
                continue;
            }

            if (currentClasses.length > 0 && isLessonRow(cells)) {
                const lessonNumber = parseInt(cells[0]);
                
                currentClasses.forEach((className, classIndex) => {
                    const classInfo = classStructure.find(c => c.class === className);
                    if (!classInfo) return;

                    const startCol = classInfo.index;
                    const lessonCol = startCol + 1;
                    const roomCol = startCol + 2;

                    if (lessonCol < cells.length) {
                        const lessonCell = cells[lessonCol];
                        const roomCell = roomCol < cells.length ? cells[roomCol] : '';

                        if (lessonCell && lessonCell.trim()) {
                            const lessonText = lessonCell.trim();
                            
                            if (shouldSkipLesson(lessonText)) {
                                console.log(`⏭️ Пропускаем урок: "${lessonText}" для класса ${className}`);
                                return;
                            }

                            const parsedLesson = parseLessonText(lessonText);
                            
                            let classroom = '';
                            if (roomCell && roomCell.trim()) {
                                classroom = roomCell.toString().trim();
                            }

                            const teacherGroups = splitTeachers(parsedLesson.teacher, classroom);
                            
                            teacherGroups.forEach((group, groupIndex) => {
                                scheduleData.push({
                                    monday_date: moment(dayDate).startOf('isoWeek').format('YYYY-MM-DD'),
                                    day_date: dayDate,
                                    day_of_week: dayOfWeek,
                                    class: className,
                                    lesson_number: lessonNumber,
                                    subject: parsedLesson.subject,
                                    teacher: group.teacher,
                                    classroom: group.classroom,
                                    group_name: teacherGroups.length > 1 ? `Группа ${groupIndex + 1}` : ''
                                });
                            });

                            console.log(`📚 ${reverseDaysMapping[dayOfWeek]} ${className} ${lessonNumber}ур: "${parsedLesson.subject}" (${group.teacher || 'нет учителя'}) каб. ${group.classroom || 'нет'}`);
                        }
                    }
                });
            }

            if (isNewClassGroup(cells) && currentClasses.length > 0) {
                console.log(`🔄 Новая группа классов, сбрасываем текущие классы`);
                currentClasses = [];
                classStructure = [];
            }
        }

        console.log(`✅ CSV парсинг завершен: ${scheduleData.length} записей для ${reverseDaysMapping[dayOfWeek]} (${dayDate})`);
        return scheduleData;

    } catch (error) {
        console.log(`❌ Ошибка парсинга CSV: ${error.message}`, 'ERROR');
        throw error;
    }
}

module.exports = {
    parseDayInfoFromFilename,
    parseCSVFile,
    reverseDaysMapping
};