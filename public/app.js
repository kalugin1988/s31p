// Основной модуль приложения
const App = {
    currentConversionId: null,
    currentScheduleData: null,
    currentMondayDate: null,

    init() {
        this.loadStats();
        this.loadWeeks();
        this.setupEventListeners();
    },

    setupEventListeners() {
        // Форма конвертации Excel в CSV
        document.getElementById('convertExcelForm').addEventListener('submit', (e) => {
            e.preventDefault();
            this.convertExcelToCSV();
        });

        // Форма загрузки CSV в базу
        document.getElementById('uploadCsvForm').addEventListener('submit', (e) => {
            e.preventDefault();
            this.uploadCSVToDatabase();
        });

        // Кнопка подтверждения загрузки
        document.getElementById('confirmUploadBtn').addEventListener('click', () => {
            this.confirmUpload();
        });

        // Кнопка отмены загрузки
        document.getElementById('cancelUploadBtn').addEventListener('click', () => {
            this.cancelUpload();
        });

        // Кнопка скачивания CSV
        document.getElementById('downloadCsvBtn').addEventListener('click', () => {
            this.downloadCSVFiles();
        });

        // Автозагрузка фильтров при выборе недели
        document.getElementById('filterWeek').addEventListener('change', function() {
            if (this.value) {
                scheduleViewer.loadFilters(this.value);
            }
        });
    },

    // Загрузка статистики
    async loadStats() {
        try {
            const response = await fetch('/stats');
            const stats = await response.json();
            
            const statsDiv = document.getElementById('stats');
            statsDiv.innerHTML = `
                <div class="stat-card">
                    <div class="stat-value">${stats.weeks_count || 0}</div>
                    <div class="stat-label">Недель в базе</div>
                </div>
                <div class="stat-card">
                    <div class="stat-value">${stats.total_lessons || 0}</div>
                    <div class="stat-label">Всего уроков</div>
                </div>
                <div class="stat-card">
                    <div class="stat-value">${stats.classes_count || 0}</div>
                    <div class="stat-label">Классов</div>
                </div>
                <div class="stat-card">
                    <div class="stat-value">${stats.teachers_count || 0}</div>
                    <div class="stat-label">Преподавателей</div>
                </div>
            `;
        } catch (error) {
            console.error('Ошибка загрузки статистики:', error);
        }
    },

    // Загрузка списка недель
    async loadWeeks() {
        try {
            const response = await fetch('/weeks');
            const weeks = await response.json();
            
            const weeksListDiv = document.getElementById('weeksList');
            const filterWeekSelect = document.getElementById('filterWeek');
            
            if (weeks.length === 0) {
                weeksListDiv.innerHTML = '<div>Нет загруженных недель</div>';
                filterWeekSelect.innerHTML = '<option value="">Выберите неделю</option>';
                return;
            }

            // Обновляем список недель
            weeksListDiv.innerHTML = weeks.map(date => `
                <div class="week-item">
                    <div>
                        <strong>Неделя с ${this.formatDate(date)}</strong>
                    </div>
                    <div>
                        <button class="delete-btn" onclick="App.deleteWeek('${date}')">Удалить</button>
                    </div>
                </div>
            `).join('');

            // Обновляем select для фильтрации
            filterWeekSelect.innerHTML = '<option value="">Выберите неделю</option>' + 
                weeks.map(date => `<option value="${date}">${this.formatDate(date)}</option>`).join('');

        } catch (error) {
            console.error('Ошибка загрузки списка недель:', error);
        }
    },

    // Конвертация Excel в CSV
    async convertExcelToCSV() {
        const fileInput = document.getElementById('excelFileInput');
        const mondayDate = document.getElementById('mondayDate').value;
        const messageDiv = document.getElementById('convertMessage');
        
        if (!fileInput.files[0] || !mondayDate) {
            this.showMessage(messageDiv, 'Заполните все поля', 'error');
            return;
        }

        const formData = new FormData();
        formData.append('excelFile', fileInput.files[0]);
        formData.append('mondayDate', mondayDate);

        try {
            this.showMessage(messageDiv, 'Конвертация Excel в CSV...', 'success');
            
            const response = await fetch('/convert-excel', {
                method: 'POST',
                body: formData
            });

            const result = await response.json();

            if (response.ok) {
                this.showMessage(messageDiv, 'Файл успешно сконвертирован в CSV!', 'success');
                fileInput.value = '';
                this.displayConversionResult(result);
            } else {
                this.showMessage(messageDiv, `Ошибка: ${result.error}`, 'error');
            }
        } catch (error) {
            this.showMessage(messageDiv, `Ошибка: ${error.message}`, 'error');
        }
    },

    // Отображение результатов конвертации
    displayConversionResult(result) {
        this.currentConversionId = result.conversionId;
        
        const resultDiv = document.getElementById('conversionResult');
        const filesListDiv = document.getElementById('convertedFilesList');
        
        filesListDiv.innerHTML = result.files.map(file => `
            <div class="converted-file-item">
                <div>
                    <strong>${this.capitalizeFirst(file.dayOfWeek)}</strong> 
                    (${this.formatDate(file.dayDate)})
                </div>
                <div>${file.rows} строк</div>
            </div>
        `).join('');
        
        resultDiv.style.display = 'block';
    },

    // Загрузка CSV в базу данных
    async uploadCSVToDatabase() {
        const fileInput = document.getElementById('csvFileInput');
        const messageDiv = document.getElementById('uploadCsvMessage');
        
        if (!fileInput.files[0]) {
            this.showMessage(messageDiv, 'Выберите CSV файл', 'error');
            return;
        }

        const formData = new FormData();
        formData.append('csvFile', fileInput.files[0]);

        try {
            this.showMessage(messageDiv, 'Загрузка и парсинг CSV файла...', 'success');
            
            const response = await fetch('/upload-csv', {
                method: 'POST',
                body: formData
            });

            const result = await response.json();

            if (response.ok) {
                this.showMessage(messageDiv, 'CSV файл успешно распарсен', 'success');
                this.displayCSVPreview(result);
            } else {
                this.showMessage(messageDiv, `Ошибка: ${result.error}`, 'error');
            }
        } catch (error) {
            this.showMessage(messageDiv, `Ошибка: ${error.message}`, 'error');
        }
    },

    // Отображение предпросмотра CSV
    displayCSVPreview(result) {
        this.currentScheduleData = result.scheduleData;
        this.currentMondayDate = result.fileInfo.mondayDate;
        
        const previewDiv = document.getElementById('csvPreview');
        const fileInfoDiv = document.getElementById('fileInfo');
        const previewTableDiv = document.getElementById('previewTable');
        
        // Информация о файле
        fileInfoDiv.innerHTML = `
            <div class="file-info">
                <p><strong>Файл:</strong> ${result.fileInfo.fileName}</p>
                <p><strong>День недели:</strong> ${this.capitalizeFirst(result.fileInfo.dayOfWeek)}</p>
                <p><strong>Дата:</strong> ${this.formatDate(result.fileInfo.dayDate)}</p>
                <p><strong>Понедельник недели:</strong> ${this.formatDate(result.fileInfo.mondayDate)}</p>
                <p><strong>Всего записей:</strong> ${result.fileInfo.totalRecords}</p>
            </div>
        `;
        
        // Таблица предпросмотра
        const previewData = result.preview;
        previewTableDiv.innerHTML = `
            <div class="preview-table">
                <table>
                    <thead>
                        <tr>
                            <th>Класс</th>
                            <th>Урок</th>
                            <th>Предмет</th>
                            <th>Преподаватель</th>
                            <th>Кабинет</th>
                        </tr>
                    </thead>
                    <tbody>
                        ${previewData.map(item => `
                            <tr>
                                <td><strong>${item.class}</strong></td>
                                <td>${item.lesson_number}</td>
                                <td>${item.subject}</td>
                                <td>${item.teacher || '-'}</td>
                                <td>${item.classroom || '-'}</td>
                            </tr>
                        `).join('')}
                    </tbody>
                </table>
                ${result.fileInfo.totalRecords > 10 ? 
                    `<p style="text-align: center; margin-top: 10px; color: #666;">
                        ... и еще ${result.fileInfo.totalRecords - 10} записей
                    </p>` : ''}
            </div>
        `;
        
        previewDiv.style.display = 'block';
    },

    // Подтверждение загрузки в базу
    async confirmUpload() {
        const messageDiv = document.getElementById('uploadCsvMessage');
        
        try {
            this.showMessage(messageDiv, 'Сохранение данных в базу...', 'success');
            
            const response = await fetch('/confirm-upload', {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json'
                },
                body: JSON.stringify({
                    scheduleData: this.currentScheduleData,
                    mondayDate: this.currentMondayDate
                })
            });

            const result = await response.json();

            if (response.ok) {
                this.showMessage(messageDiv, 
                    `Данные успешно сохранены! Записей: ${result.statistics.totalRecords}`, 
                    'success'
                );
                this.cancelUpload();
                this.loadStats();
                this.loadWeeks();
            } else {
                this.showMessage(messageDiv, `Ошибка: ${result.error}`, 'error');
            }
        } catch (error) {
            this.showMessage(messageDiv, `Ошибка: ${error.message}`, 'error');
        }
    },

    // Отмена загрузки
    cancelUpload() {
        const previewDiv = document.getElementById('csvPreview');
        const fileInput = document.getElementById('csvFileInput');
        
        previewDiv.style.display = 'none';
        fileInput.value = '';
        this.currentScheduleData = null;
        this.currentMondayDate = null;
    },

    // Скачивание CSV файлов
    downloadCSVFiles() {
        if (this.currentConversionId) {
            window.open(`/download-csv/${this.currentConversionId}`, '_blank');
        }
    },

    // Удаление недели
    async deleteWeek(mondayDate) {
        if (!confirm(`Удалить неделю с ${this.formatDate(mondayDate)}?`)) {
            return;
        }

        try {
            const response = await fetch(`/week/${mondayDate}`, {
                method: 'DELETE'
            });

            const result = await response.json();

            if (response.ok) {
                alert(`Неделя удалена. Удалено записей: ${result.deletedRecords}`);
                this.loadStats();
                this.loadWeeks();
                document.getElementById('scheduleData').innerHTML = 
                    '<div class="loading">Выберите неделю для просмотра расписания</div>';
            } else {
                alert(`Ошибка: ${result.error}`);
            }
        } catch (error) {
            alert(`Ошибка: ${error.message}`);
        }
    },

    // Вспомогательные функции
    showMessage(element, message, type) {
        element.innerHTML = `<div class="message ${type}">${message}</div>`;
        setTimeout(() => element.innerHTML = '', 5000);
    },

    formatDate(dateString) {
        const date = new Date(dateString);
        return date.toLocaleDateString('ru-RU');
    },

    capitalizeFirst(str) {
        return str.charAt(0).toUpperCase() + str.slice(1);
    }
};

// Модуль для работы с расписанием
const scheduleViewer = {
    async loadFilters(mondayDate) {
        if (!mondayDate) return;
        
        try {
            const response = await fetch(`/filters?mondayDate=${mondayDate}`);
            const filters = await response.json();
            
            this.updateSelect('filterDay', filters.days);
            this.updateSelect('filterClass', filters.classes);
            this.updateSelect('filterTeacher', filters.teachers);
            this.updateSelect('filterSubject', filters.subjects);
            
        } catch (error) {
            console.error('Ошибка загрузки фильтров:', error);
        }
    },

    updateSelect(selectId, options) {
        const select = document.getElementById(selectId);
        const currentValue = select.value;
        
        select.innerHTML = '<option value="">Все</option>' + 
            options.map(option => `<option value="${option}">${option}</option>`).join('');
        
        // Восстанавливаем предыдущее значение если оно есть в новых опциях
        if (options.includes(currentValue)) {
            select.value = currentValue;
        }
    },

    async loadSchedule() {
        const mondayDate = document.getElementById('filterWeek').value;
        const day = document.getElementById('filterDay').value;
        const classFilter = document.getElementById('filterClass').value;
        const teacher = document.getElementById('filterTeacher').value;
        const subject = document.getElementById('filterSubject').value;
        
        if (!mondayDate) {
            alert('Выберите неделю для просмотра');
            return;
        }
        
        try {
            const params = new URLSearchParams({
                mondayDate: mondayDate,
                day: day,
                class: classFilter,
                teacher: teacher,
                subject: subject
            });
            
            const response = await fetch(`/schedule?${params}`);
            const data = await response.json();
            
            this.displayScheduleData(data);
            
        } catch (error) {
            console.error('Ошибка загрузки расписания:', error);
            document.getElementById('scheduleData').innerHTML = 
                '<div class="error">Ошибка загрузки расписания</div>';
        }
    },

    displayScheduleData(data) {
        const scheduleDiv = document.getElementById('scheduleData');
        
        if (!data.data || data.data.length === 0) {
            scheduleDiv.innerHTML = '<div class="message">Нет данных для отображения</div>';
            return;
        }

        let tableHTML = `
            <div>
                <p><strong>Неделя с:</strong> ${App.formatDate(data.mondayDate)}</p>
                <p><strong>Всего записей:</strong> ${data.totalRecords}, <strong>Отфильтровано:</strong> ${data.filteredRecords}</p>
            </div>
            <table>
                <thead>
                    <tr>
                        <th>День</th>
                        <th>Дата</th>
                        <th>Класс</th>
                        <th>Урок</th>
                        <th>Предмет</th>
                        <th>Преподаватель</th>
                        <th>Кабинет</th>
                    </tr>
                </thead>
                <tbody>
                    ${data.data.map(item => `
                        <tr>
                            <td>${App.capitalizeFirst(item.day_of_week)}</td>
                            <td>${App.formatDate(item.day_date)}</td>
                            <td><strong>${item.class}</strong></td>
                            <td>${item.lesson_number}</td>
                            <td>${item.subject}</td>
                            <td>${item.teacher || '-'}</td>
                            <td>${item.classroom || '-'}</td>
                        </tr>
                    `).join('')}
                </tbody>
            </table>
        `;

        scheduleDiv.innerHTML = tableHTML;
    },

    clearFilters() {
        document.getElementById('filterDay').value = '';
        document.getElementById('filterClass').value = '';
        document.getElementById('filterTeacher').value = '';
        document.getElementById('filterSubject').value = '';
        this.loadSchedule();
    }
};

// Инициализация приложения
document.addEventListener('DOMContentLoaded', function() {
    App.init();
});