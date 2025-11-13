const sqlite3 = require('sqlite3').verbose();
const path = require('path');
const fs = require('fs');
const moment = require('moment');

const dbPath = path.join('database', 'school_schedule.db');
let db;

function initialize() {
    return new Promise((resolve, reject) => {
        db = new sqlite3.Database(dbPath, (err) => {
            if (err) {
                console.error('❌ Ошибка подключения к БД:', err.message);
                reject(err);
            } else {
                console.log('✅ Подключение к SQLite базе установлено');
                createTable().then(resolve).catch(reject);
            }
        });
    });
}

function createTable() {
    return new Promise((resolve, reject) => {
        const createTableSQL = `
            CREATE TABLE IF NOT EXISTS schedules (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                monday_date DATE NOT NULL,
                day_date DATE NOT NULL,
                day_of_week TEXT NOT NULL,
                class TEXT NOT NULL,
                lesson_number INTEGER NOT NULL,
                subject TEXT NOT NULL,
                teacher TEXT,
                classroom TEXT,
                group_name TEXT,
                created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
                updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
                UNIQUE(day_date, class, lesson_number, group_name)
            )
        `;
        
        db.run(createTableSQL, (err) => {
            if (err) {
                reject(err);
            } else {
                console.log('✅ Таблица schedules создана/проверена');
                resolve();
            }
        });
    });
}

function saveScheduleToDatabase(scheduleData, mondayDate) {
    return new Promise((resolve, reject) => {
        db.run('BEGIN TRANSACTION', (err) => {
            if (err) return reject(err);

            const deleteSQL = `DELETE FROM schedules WHERE monday_date = ?`;
            db.run(deleteSQL, [mondayDate], function(err) {
                if (err) {
                    db.run('ROLLBACK');
                    return reject(err);
                }

                console.log(`🗑️ Удалено старых записей: ${this.changes}`);

                if (scheduleData.length === 0) {
                    db.run('COMMIT', (err) => {
                        if (err) reject(err);
                        else resolve({ inserted: 0, errors: 0, total: 0 });
                    });
                    return;
                }

                const insertSQL = `
                    INSERT INTO schedules 
                    (monday_date, day_date, day_of_week, class, lesson_number, subject, teacher, classroom, group_name) 
                    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
                `;

                let inserted = 0;
                let errors = 0;
                const total = scheduleData.length;

                scheduleData.forEach((item, index) => {
                    db.run(insertSQL, [
                        item.monday_date,
                        item.day_date,
                        item.day_of_week,
                        item.class,
                        item.lesson_number,
                        item.subject,
                        item.teacher,
                        item.classroom,
                        item.group_name
                    ], function(err) {
                        if (err) {
                            errors++;
                            console.log(`Ошибка вставки записи: ${err.message}`);
                        } else {
                            inserted++;
                        }

                        if (index === total - 1) {
                            db.run('COMMIT', (err) => {
                                if (err) {
                                    db.run('ROLLBACK');
                                    reject(err);
                                } else {
                                    console.log(`💾 Сохранено в БД: ${inserted}/${total} записей`);
                                    resolve({ inserted, errors, total });
                                }
                            });
                        }
                    });
                });
            });
        });
    });
}

function getWeeks(callback) {
    const sql = `SELECT DISTINCT monday_date FROM schedules ORDER BY monday_date DESC`;
    
    db.all(sql, [], (err, rows) => {
        if (err) {
            callback(err);
        } else {
            callback(null, rows.map(row => row.monday_date));
        }
    });
}

function getFilters(mondayDate, callback) {
    let sql = `
        SELECT 
            GROUP_CONCAT(DISTINCT class) as classes,
            GROUP_CONCAT(DISTINCT day_of_week) as days,
            GROUP_CONCAT(DISTINCT teacher) as teachers,
            GROUP_CONCAT(DISTINCT subject) as subjects
        FROM schedules
    `;
    
    const params = [];
    
    if (mondayDate) {
        sql += ` WHERE monday_date = ?`;
        params.push(mondayDate);
    }
    
    db.get(sql, params, (err, row) => {
        if (err) {
            callback(err);
        } else {
            const filters = {
                classes: row.classes ? row.classes.split(',').sort() : [],
                days: row.days ? row.days.split(',').sort() : [],
                teachers: row.teachers ? row.teachers.split(',').filter(t => t).sort() : [],
                subjects: row.subjects ? row.subjects.split(',').sort() : []
            };
            callback(null, filters);
        }
    });
}

function getSchedule(mondayDate, filters, callback) {
    let sql = `
        SELECT * FROM schedules 
        WHERE monday_date = ?
    `;
    const params = [mondayDate];
    
    if (filters.day) {
        sql += ` AND day_of_week = ?`;
        params.push(filters.day);
    }
    
    if (filters.class) {
        sql += ` AND class = ?`;
        params.push(filters.class);
    }
    
    if (filters.teacher) {
        sql += ` AND teacher LIKE ?`;
        params.push(`%${filters.teacher}%`);
    }
    
    if (filters.subject) {
        sql += ` AND subject LIKE ?`;
        params.push(`%${filters.subject}%`);
    }
    
    if (filters.lesson) {
        sql += ` AND lesson_number = ?`;
        params.push(parseInt(filters.lesson));
    }
    
    sql += ` ORDER BY class, day_of_week, lesson_number`;
    
    db.all(sql, params, (err, rows) => {
        if (err) {
            callback(err);
        } else {
            const countSQL = `SELECT COUNT(*) as total FROM schedules WHERE monday_date = ?`;
            db.get(countSQL, [mondayDate], (countErr, countRow) => {
                if (countErr) {
                    console.log(`Ошибка подсчета записей: ${countErr.message}`);
                }
                
                callback(null, {
                    mondayDate: mondayDate,
                    totalRecords: countRow ? countRow.total : 0,
                    filteredRecords: rows.length,
                    data: rows
                });
            });
        }
    });
}

function deleteWeek(mondayDate, callback) {
    const sql = `DELETE FROM schedules WHERE monday_date = ?`;
    
    db.run(sql, [mondayDate], function(err) {
        if (err) {
            callback(err);
        } else {
            callback(null, { 
                message: `Неделя с ${mondayDate} удалена`,
                deletedRecords: this.changes
            });
        }
    });
}

function getStats(callback) {
    const sql = `
        SELECT 
            COUNT(DISTINCT monday_date) as weeks_count,
            COUNT(*) as total_lessons,
            COUNT(DISTINCT class) as classes_count,
            COUNT(DISTINCT teacher) as teachers_count
        FROM schedules
    `;
    
    db.get(sql, [], (err, row) => {
        if (err) {
            callback(err);
        } else {
            callback(null, row);
        }
    });
}

function close(callback) {
    if (db) {
        db.close(callback);
    } else {
        callback(null);
    }
}

module.exports = {
    initialize,
    saveScheduleToDatabase,
    getWeeks,
    getFilters,
    getSchedule,
    deleteWeek,
    getStats,
    close
};