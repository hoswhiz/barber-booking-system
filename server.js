const express = require('express');
const fs = require('fs').promises;
const path = require('path');
const moment = require('moment-jalaali');

const app = express();
const PORT = process.env.PORT || 3000;

// Middleware
app.use(express.json());
app.use(express.urlencoded({ extended: true }));
app.use(express.static('public'));
app.set('view engine', 'ejs');

// مسیر فایل‌ها
const DATA_FILE = path.join(__dirname, 'data', 'appointments.json');
const BACKUP_FILE = path.join(__dirname, 'data', 'settings_backup.json');

// تنظیمات پیش‌فرض
const DEFAULT_SETTINGS = {
    startHour: 9,
    endHour: 20,
    lunchBreak: true,
    lunchStart: 12,
    lunchEnd: 14,
    slotDuration: 30,
    maxFutureDays: 2
};

// تابع بک‌آپ گیری
async function backupSettings(settings) {
    try {
        const backupData = {
            settings: settings,
            backupTime: new Date().toISOString(),
            backupTimePersian: moment().format('jYYYY/jMM/jDD HH:mm:ss')
        };
        await fs.writeFile(BACKUP_FILE, JSON.stringify(backupData, null, 2), 'utf8');
        console.log('✅ بک‌آپ تنظیمات ایجاد شد');
    } catch (error) {
        console.error('❌ خطا در بک‌آپ گیری:', error.message);
    }
}

// تابع بارگذاری داده‌ها
async function loadAppointments() {
    try {
        const data = await fs.readFile(DATA_FILE, 'utf8');
        const parsedData = JSON.parse(data);
        
        // اعتبارسنجی داده‌ها
        if (!parsedData.settings || typeof parsedData.settings !== 'object') {
            console.log('⚠️ تنظیمات نامعتبر، استفاده از پیش‌فرض');
            parsedData.settings = { ...DEFAULT_SETTINGS };
        }
        
        // اطمینان از وجود فیلدهای ضروری
        parsedData.settings = {
            ...DEFAULT_SETTINGS,
            ...parsedData.settings
        };
        
        // اعتبارسنجی appointments
        if (!Array.isArray(parsedData.appointments)) {
            parsedData.appointments = [];
        }
        
        // اگر slots وجود ندارد، ایجاد کن
        if (!parsedData.settings.slots || !Array.isArray(parsedData.settings.slots)) {
            parsedData.settings.slots = generateSlots(parsedData.settings);
        }
        
        return parsedData;
    } catch (error) {
        console.log('📁 فایل داده یافت نشد، ایجاد فایل جدید');
        
        const initialData = {
            appointments: [],
            settings: {
                ...DEFAULT_SETTINGS,
                slots: generateSlots(DEFAULT_SETTINGS)
            }
        };
        
        await saveAppointments(initialData);
        return initialData;
    }
}

// تابع ذخیره داده‌ها
async function saveAppointments(data) {
    try {
        // اعتبارسنجی
        if (!data || !data.settings || !Array.isArray(data.appointments)) {
            throw new Error('داده‌های نامعتبر');
        }
        
        // اطمینان از وجود فیلدهای تنظیمات
        data.settings = {
            ...DEFAULT_SETTINGS,
            ...data.settings
        };
        
        // ایجاد پوشه اگر وجود ندارد
        await fs.mkdir(path.dirname(DATA_FILE), { recursive: true });
        
        // ذخیره فایل اصلی
        await fs.writeFile(DATA_FILE, JSON.stringify(data, null, 2), 'utf8');
        
        // بک‌آپ گیری
        await backupSettings(data.settings);
        
        console.log('💾 داده‌ها ذخیره شدند');
        return true;
    } catch (error) {
        console.error('❌ خطا در ذخیره:', error.message);
        throw error;
    }
}

// تابع تولید اسلات‌ها
function generateSlots(settings) {
    const slots = [];
    const now = moment();
    
    const maxDays = settings.maxFutureDays || DEFAULT_SETTINGS.maxFutureDays;
    const startHour = settings.startHour || DEFAULT_SETTINGS.startHour;
    const endHour = settings.endHour || DEFAULT_SETTINGS.endHour;
    const slotDuration = settings.slotDuration || DEFAULT_SETTINGS.slotDuration;
    const lunchBreak = settings.lunchBreak !== undefined ? settings.lunchBreak : DEFAULT_SETTINGS.lunchBreak;
    const lunchStart = settings.lunchStart || DEFAULT_SETTINGS.lunchStart;
    const lunchEnd = settings.lunchEnd || DEFAULT_SETTINGS.lunchEnd;
    
    for (let day = 0; day < maxDays; day++) {
        const date = now.clone().add(day, 'days');
        const dateStr = date.format('jYYYY/jMM/jDD');
        
        for (let hour = startHour; hour < endHour; hour++) {
            // زمان ناهار
            if (lunchBreak && hour >= lunchStart && hour < lunchEnd) {
                continue;
            }
            
            const timeSlots = Math.floor(60 / slotDuration);
            for (let i = 0; i < timeSlots; i++) {
                const minute = i * slotDuration;
                const time = `${hour.toString().padStart(2, '0')}:${minute.toString().padStart(2, '0')}`;
                
                const slotTime = date.clone().hour(hour).minute(minute);
                if (slotTime.isBefore(now.clone().add(30, 'minutes'))) {
                    continue;
                }
                
                const slotId = `${dateStr}-${hour.toString().padStart(2, '0')}-${minute.toString().padStart(2, '0')}`;
                
                slots.push({
                    id: slotId,
                    date: dateStr,
                    time: time,
                    isAvailable: true,
                    timestamp: slotTime.valueOf()
                });
            }
        }
    }
    
    console.log(`📅 ${slots.length} اسلات تولید شد`);
    return slots;
}

async function updateSlots() {
    const data = await loadAppointments();
    const now = moment();
    
    // حذف نوبت‌های گذشته
    data.appointments = data.appointments.filter(apt => {
        try {
            // از slotId تاریخ و زمان رو استخراج کن
            const [dateStr, hourStr, minuteStr] = apt.slotId.split('-');
            
            // تاریخ و زمان نوبت رو بساز (روش مطمئن‌تر)
            const slotDateTime = moment(dateStr, 'jYYYY/jMM/jDD')
                .hour(parseInt(hourStr))
                .minute(parseInt(minuteStr))
                .second(0);
            
            // اگر نوبت گذشته بود، حذفش کن
            return slotDateTime.isAfter(now);
            
        } catch (error) {
            console.error('خطا در پردازش نوبت:', apt.slotId, error);
            return true; // اگر خطا داشت، نگهش دار
        }
    });
    
    // بقیه کد...
    const newSlots = generateSlots(data.settings);
    
    const reservedSlots = new Set();
    data.appointments.forEach(apt => {
        reservedSlots.add(apt.slotId);
    });
    
    data.settings.slots = newSlots.map(slot => ({
        ...slot,
        isAvailable: !reservedSlots.has(slot.id)
    }));
    
    await saveAppointments(data);
    return data;
}

// صفحه اصلی
app.get('/', async (req, res) => {
    await updateSlots();
    const data = await loadAppointments();
    
    res.render('index', {
        today: moment().format('jYYYY/jMM/jDD'),
        tomorrow: moment().add(1, 'days').format('jYYYY/jMM/jDD'),
        dayAfterTomorrow: moment().add(2, 'days').format('jYYYY/jMM/jDD')
    });
});

// صفحه ادمین
app.get('/admin', async (req, res) => {
    const data = await loadAppointments();
    
    // فرمت تاریخ نوبت‌ها
    const formattedAppointments = data.appointments.map(apt => {
        let formattedTime = 'نامشخص';
        try {
            formattedTime = moment(apt.timestamp).format('jYYYY/jMM/jDD HH:mm');
        } catch (e) {
            console.error('خطا در فرمت تاریخ:', e.message);
        }
        
        return {
            ...apt,
            formattedTime: formattedTime
        };
    });
    
    res.render('admin', {
        appointments: formattedAppointments,
        settings: data.settings,
        today: moment().format('jYYYY/jMM/jDD'),
        backupExists: await checkBackupExists()
    });
});

// بررسی وجود بک‌آپ
async function checkBackupExists() {
    try {
        await fs.access(BACKUP_FILE);
        return true;
    } catch {
        return false;
    }
}

// API دریافت اسلات‌ها
app.get('/api/slots', async (req, res) => {
    try {
        const data = await updateSlots();
        res.json(data.settings.slots);
    } catch (error) {
        res.status(500).json({ 
            success: false, 
            message: 'خطا در دریافت اسلات‌ها' 
        });
    }
});

// API ثبت نوبت
app.post('/api/appointments', async (req, res) => {
    try {
        const { slotId, fullName, phone } = req.body;
        
        // اعتبارسنجی
        if (!slotId || !fullName || !phone) {
            return res.status(400).json({ 
                success: false, 
                message: 'لطفا تمام فیلدها را پر کنید' 
            });
        }
        
        if (!/^09[0-9]{9}$/.test(phone)) {
            return res.status(400).json({ 
                success: false, 
                message: 'شماره تلفن معتبر نیست (فرمت: 09123456789)' 
            });
        }
        
        const data = await loadAppointments();
        
        // بررسی تکراری بودن شماره
        const existingAppointment = data.appointments.find(apt => apt.phone === phone);
        if (existingAppointment) {
            return res.status(400).json({ 
                success: false, 
                message: 'این شماره قبلا نوبت گرفته است' 
            });
        }
        
        // یافتن اسلات
        const slot = data.settings.slots.find(s => s.id === slotId);
        if (!slot) {
            return res.status(400).json({ 
                success: false, 
                message: 'این نوبت وجود ندارد' 
            });
        }
        
        if (!slot.isAvailable) {
            return res.status(400).json({ 
                success: false, 
                message: 'این نوبت قبلا رزرو شده است' 
            });
        }
        
        // بررسی 48 ساعت آینده
        const slotTime = slot.timestamp;
        const now = moment().valueOf();
        if (slotTime > now + (48 * 60 * 60 * 1000)) {
            return res.status(400).json({ 
                success: false, 
                message: 'نوبت‌گیری فقط تا 48 ساعت آینده امکان‌پذیر است' 
            });
        }
        
        // ایجاد نوبت
        const appointment = {
            id: Date.now().toString(),
            slotId: slotId,
            fullName: fullName,
            phone: phone,
            timestamp: Date.now(),
            date: slot.date,
            time: slot.time
        };
        
        // آپدیت اسلات
        const slotIndex = data.settings.slots.findIndex(s => s.id === slotId);
        if (slotIndex !== -1) {
            data.settings.slots[slotIndex].isAvailable = false;
        }
        
        data.appointments.push(appointment);
        
        await saveAppointments(data);
        
        res.json({ 
            success: true, 
            appointment: appointment,
            message: 'نوبت با موفقیت ثبت شد'
        });
        
    } catch (error) {
        console.error('خطا در ثبت نوبت:', error.message);
        res.status(500).json({ 
            success: false, 
            message: 'خطا در ثبت نوبت' 
        });
    }
});

// API دریافت تنظیمات
app.get('/api/settings', async (req, res) => {
    try {
        const data = await loadAppointments();
        res.json(data.settings);
    } catch (error) {
        res.status(500).json({ 
            success: false, 
            message: 'خطا در دریافت تنظیمات' 
        });
    }
});

// API ذخیره تنظیمات
app.put('/api/settings', async (req, res) => {
    try {
        const newSettings = req.body;
        
        // اعتبارسنجی
        if (newSettings.startHour >= newSettings.endHour) {
            return res.status(400).json({ 
                success: false, 
                message: 'ساعت شروع باید قبل از ساعت پایان باشد' 
            });
        }
        
        if (newSettings.slotDuration < 15 || newSettings.slotDuration > 120) {
            return res.status(400).json({ 
                success: false, 
                message: 'مدت زمان نوبت باید بین 15 تا 120 دقیقه باشد' 
            });
        }
        
        if (newSettings.maxFutureDays < 1 || newSettings.maxFutureDays > 7) {
            return res.status(400).json({ 
                success: false, 
                message: 'حداکثر روزهای آینده باید بین 1 تا 7 باشد' 
            });
        }
        
        if (newSettings.lunchBreak && newSettings.lunchStart >= newSettings.lunchEnd) {
            return res.status(400).json({ 
                success: false, 
                message: 'ساعت شروع ناهار باید قبل از ساعت پایان باشد' 
            });
        }
        
        const data = await loadAppointments();
        
        // آپدیت تنظیمات
        Object.keys(newSettings).forEach(key => {
            if (newSettings[key] !== undefined) {
                data.settings[key] = newSettings[key];
            }
        });
        
        // تولید اسلات‌های جدید
        data.settings.slots = generateSlots(data.settings);
        
        // آپدیت وضعیت اسلات رزرو شده
        const reservedSlots = new Set();
        data.appointments.forEach(apt => {
            reservedSlots.add(apt.slotId);
        });
        
        data.settings.slots = data.settings.slots.map(slot => ({
            ...slot,
            isAvailable: !reservedSlots.has(slot.id)
        }));
        
        await saveAppointments(data);
        
        res.json({ 
            success: true, 
            message: 'تنظیمات با موفقیت ذخیره شد',
            settings: data.settings
        });
        
    } catch (error) {
        console.error('خطا در ذخیره تنظیمات:', error.message);
        res.status(500).json({ 
            success: false, 
            message: 'خطا در ذخیره تنظیمات' 
        });
    }
});

// API اطلاعات بک‌آپ
app.get('/api/backup/info', async (req, res) => {
    try {
        const backupData = await fs.readFile(BACKUP_FILE, 'utf8');
        const parsedBackup = JSON.parse(backupData);
        
        res.json({ 
            success: true, 
            exists: true,
            backupTime: parsedBackup.backupTime,
            backupTimePersian: parsedBackup.backupTimePersian,
            settings: parsedBackup.settings
        });
    } catch (error) {
        res.json({ 
            success: false, 
            exists: false,
            message: 'بک‌آپ یافت نشد'
        });
    }
});

// API بازیابی بک‌آپ
app.post('/api/backup/restore', async (req, res) => {
    try {
        const backupData = await fs.readFile(BACKUP_FILE, 'utf8');
        const parsedBackup = JSON.parse(backupData);
        
        const data = await loadAppointments();
        data.settings = parsedBackup.settings;
        data.settings.slots = generateSlots(data.settings);
        
        await saveAppointments(data);
        
        res.json({ 
            success: true, 
            message: 'تنظیمات از بک‌آپ بازیابی شد',
            backupTime: parsedBackup.backupTimePersian
        });
        
    } catch (error) {
        res.status(500).json({ 
            success: false, 
            message: 'خطا در بازیابی بک‌آپ' 
        });
    }
});

// API وضعیت سیستم
app.get('/api/system/status', async (req, res) => {
    try {
        const data = await loadAppointments();
        
        res.json({
            success: true,
            totalSlots: data.settings.slots.length,
            availableSlots: data.settings.slots.filter(s => s.isAvailable).length,
            reservedSlots: data.settings.slots.filter(s => !s.isAvailable).length,
            totalAppointments: data.appointments.length,
            settings: {
                startHour: data.settings.startHour,
                endHour: data.settings.endHour,
                slotDuration: data.settings.slotDuration,
                maxFutureDays: data.settings.maxFutureDays
            }
        });
    } catch (error) {
        res.status(500).json({ 
            success: false, 
            message: 'خطا در دریافت وضعیت سیستم' 
        });
    }
});

// API حذف نوبت
app.delete('/api/appointments/:id', async (req, res) => {
    try {
        const { id } = req.params;
        
        const data = await loadAppointments();
        const appointmentIndex = data.appointments.findIndex(apt => apt.id === id);
        
        if (appointmentIndex === -1) {
            return res.status(404).json({ 
                success: false, 
                message: 'نوبت پیدا نشد' 
            });
        }
        
        const appointment = data.appointments[appointmentIndex];
        
        // آزاد کردن اسلات
        const slotIndex = data.settings.slots.findIndex(s => s.id === appointment.slotId);
        if (slotIndex !== -1) {
            data.settings.slots[slotIndex].isAvailable = true;
        }
        
        // حذف نوبت
        data.appointments.splice(appointmentIndex, 1);
        
        await saveAppointments(data);
        
        res.json({ 
            success: true, 
            message: 'نوبت با موفقیت حذف شد'
        });
        
    } catch (error) {
        res.status(500).json({ 
            success: false, 
            message: 'خطا در حذف نوبت' 
        });
    }
});

// API ترمیم سیستم
app.get('/api/system/repair', async (req, res) => {
    try {
        // حذف فایل‌ها و شروع مجدد
        try {
            await fs.unlink(DATA_FILE);
            await fs.unlink(BACKUP_FILE);
        } catch (e) {
            // فایل‌ها وجود ندارند، مشکلی نیست
        }
        
        // ایجاد فایل جدید
        const initialData = {
            appointments: [],
            settings: {
                ...DEFAULT_SETTINGS,
                slots: generateSlots(DEFAULT_SETTINGS)
            }
        };
        
        await saveAppointments(initialData);
        
        res.json({ 
            success: true, 
            message: 'سیستم با موفقیت ترمیم شد'
        });
        
    } catch (error) {
        res.status(500).json({ 
            success: false, 
            message: 'خطا در ترمیم سیستم' 
        });
    }
});

// شروع سرور
app.listen(PORT, () => {
    console.log(`🚀 سرور اجرا شد: http://localhost:${PORT}`);
    console.log('🏠 صفحه اصلی: http://localhost:3000');
    console.log('👨‍💼 پنل ادمین: http://localhost:3000/admin');
    console.log('✅ سیستم آماده است');
});