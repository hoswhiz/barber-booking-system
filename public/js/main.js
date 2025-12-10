$(document).ready(function () {
  let selectedSlot = null;

  // بارگذاری اولیه
  loadSlots();

  // رویداد کلیک روی اسلات
  $(document).on("click", ".slot-available", function () {
    $(".slot").removeClass("slot-selected");
    $(this).addClass("slot-selected");
    selectedSlot = $(this).data("id");
    $("#submitBtn").prop("disabled", false);
  });

  // ثبت فرم نوبت
  $("#appointmentForm").on("submit", function (e) {
    e.preventDefault();

    if (!selectedSlot) {
      showMessage("لطفا یک نوبت انتخاب کنید", "error");
      return;
    }

    const fullName = $("#fullName").val().trim();
    const phone = $("#phone").val().trim();

    if (!fullName || !phone) {
      showMessage("لطفا تمام فیلدها را پر کنید", "error");
      return;
    }

    if (!/^09[0-9]{9}$/.test(phone)) {
      showMessage("شماره تلفن معتبر نیست (فرمت: 09123456789)", "error");
      return;
    }

    const $btn = $("#submitBtn");
    $btn
      .prop("disabled", true)
      .html('<i class="fas fa-spinner fa-spin"></i> در حال ثبت...');

    // ارسال درخواست
    $.ajax({
      url: "/api/appointments",
      method: "POST",
      contentType: "application/json",
      data: JSON.stringify({
        slotId: selectedSlot,
        fullName: fullName,
        phone: phone,
      }),
      success: function (response) {
        if (response.success) {
          showMessage(response.message, "success");
          $("#appointmentForm")[0].reset();
          $(".slot").removeClass("slot-selected");
          selectedSlot = null;

          // بارگذاری مجدد اسلات‌ها
          setTimeout(() => loadSlots(), 1000);
        } else {
          showMessage(response.message, "error");
        }
      },
      error: function (xhr) {
        const error = xhr.responseJSON || {};
        showMessage(error.message || "خطا در ثبت نوبت", "error");
      },
      complete: function () {
        $btn
          .prop("disabled", false)
          .html('<i class="fas fa-check"></i> ثبت نوبت');
      },
    });
  });

  // دکمه رفرش اسلات
  $("#refreshSlotsBtn").on("click", function () {
    const $btn = $(this);
    $btn.find("i").addClass("fa-spin");

    loadSlots();

    setTimeout(() => {
      $btn.find("i").removeClass("fa-spin");
      showMessage("لیست نوبت‌ها به‌روزرسانی شد", "success");
    }, 1000);
  });

  // تابع بارگذاری اسلات‌ها
  function loadSlots() {
    $.get("/api/slots")
      .done(function (slots) {
        renderSlots(slots);
      })
      .fail(function () {
        showMessage("خطا در بارگذاری نوبت‌ها", "error");
      });
  }

  // تابع نمایش اسلات‌ها
  function renderSlots(slots) {
    const $container = $("#slotsContainer");
    $container.empty();

    if (!slots || slots.length === 0) {
      $container.html(`
                <div style="text-align: center; padding: 40px; color: #666;">
                    <i class="fas fa-calendar-times" style="font-size: 3rem; margin-bottom: 15px;"></i>
                    <p>هیچ نوبتی برای نمایش وجود ندارد</p>
                </div>
            `);
      return;
    }

    // گروه‌بندی بر اساس تاریخ
    const slotsByDate = {};
    slots.forEach((slot) => {
      if (!slotsByDate[slot.date]) {
        slotsByDate[slot.date] = [];
      }
      slotsByDate[slot.date].push(slot);
    });

    // نمایش هر گروه
    Object.keys(slotsByDate)
      .sort()
      .forEach((date) => {
        const $dateGroup = $('<div class="date-group"></div>');
        $dateGroup.append(`<h4 class="date-title">${formatDate(date)}</h4>`);

        const $slotsGrid = $('<div class="slots-container"></div>');

        // مرتب‌سازی بر اساس زمان
        slotsByDate[date]
          .sort((a, b) => {
            const [aHour, aMinute] = a.time.split(":").map(Number);
            const [bHour, bMinute] = b.time.split(":").map(Number);
            return aHour * 60 + aMinute - (bHour * 60 + bMinute);
          })
          .forEach((slot) => {
            const slotClass = slot.isAvailable
              ? "slot-available"
              : "slot-unavailable";
            const $slot = $(`
                    <div class="slot ${slotClass}" data-id="${slot.id}" title="${slot.time}">
                        <div class="slot-time">${slot.time}</div>
                    </div>
                `);
            $slotsGrid.append($slot);
          });

        $dateGroup.append($slotsGrid);
        $container.append($dateGroup);
      });
  }

  // تابع نمایش پیام
  function showMessage(message, type) {
    const $messageDiv = $("#message");
    $messageDiv
      .removeClass("message-success message-error")
      .addClass(`message-${type}`)
      .html(message)
      .fadeIn();

    if (type === "success") {
      setTimeout(() => $messageDiv.fadeOut(), 5000);
    }
  }

  // تابع فرمت تاریخ
  function formatDate(dateStr) {
    const parts = dateStr.split("/");
    if (parts.length !== 3) return dateStr;

    const months = [
      "فروردین",
      "اردیبهشت",
      "خرداد",
      "تیر",
      "مرداد",
      "شهریور",
      "مهر",
      "آبان",
      "آذر",
      "دی",
      "بهمن",
      "اسفند",
    ];

    const year = parts[0];
    const month = parseInt(parts[1]) - 1;
    const day = parts[2];

    if (month < 0 || month > 11) return dateStr;

    return `${day} ${months[month]} ${year}`;
  }
});

// کدهای پنل ادمین
if (window.location.pathname.includes("admin")) {
  $(document).ready(function () {
    // بارگذاری تنظیمات
    loadSettings();

    // بارگذاری اطلاعات
    loadBackupInfo();
    loadSystemStatus();

    // رویداد تغییر وضعیت ناهار
    $("#lunchBreak").on("change", function () {
      const isChecked = $(this).is(":checked");
      $("#lunchStart, #lunchEnd").prop("disabled", !isChecked);
    });

    // ذخیره تنظیمات
    $("#saveSettingsBtn").on("click", function () {
      const settings = {
        startHour: parseInt($("#startHour").val()),
        endHour: parseInt($("#endHour").val()),
        slotDuration: parseInt($("#slotDuration").val()),
        maxFutureDays: parseInt($("#maxFutureDays").val()),
        lunchBreak: $("#lunchBreak").is(":checked"),
        lunchStart: parseInt($("#lunchStart").val()),
        lunchEnd: parseInt($("#lunchEnd").val()),
      };

      // اعتبارسنجی
      if (settings.startHour >= settings.endHour) {
        alert("ساعت شروع باید قبل از ساعت پایان باشد");
        return;
      }

      if (settings.slotDuration < 15 || settings.slotDuration > 120) {
        alert("مدت زمان هر نوبت باید بین 15 تا 120 دقیقه باشد");
        return;
      }

      if (settings.maxFutureDays < 1 || settings.maxFutureDays > 7) {
        alert("حداکثر روزهای آینده باید بین 1 تا 7 باشد");
        return;
      }

      if (settings.lunchBreak && settings.lunchStart >= settings.lunchEnd) {
        alert("ساعت شروع ناهار باید قبل از ساعت پایان باشد");
        return;
      }

      const $btn = $(this);
      $btn
        .prop("disabled", true)
        .html('<i class="fas fa-spinner fa-spin"></i> در حال ذخیره...');

      $.ajax({
        url: "/api/settings",
        method: "PUT",
        contentType: "application/json",
        data: JSON.stringify(settings),
        success: function (response) {
          if (response.success) {
            alert("✅ " + response.message);
            setTimeout(() => window.location.reload(), 1000);
          } else {
            alert("❌ " + response.message);
            $btn
              .prop("disabled", false)
              .html('<i class="fas fa-save"></i> ذخیره تنظیمات');
          }
        },
        error: function (xhr) {
          const error = xhr.responseJSON || {};
          alert("❌ خطا: " + (error.message || "خطای سرور"));
          $btn
            .prop("disabled", false)
            .html('<i class="fas fa-save"></i> ذخیره تنظیمات');
        },
      });
    });

    // بازیابی بک‌آپ
    $("#restoreBackupBtn").on("click", function () {
      if (
        confirm(
          "آیا از بازیابی تنظیمات از بک‌آپ مطمئن هستید؟\nتنظیمات فعلی از دست خواهند رفت."
        )
      ) {
        const $btn = $(this);
        $btn
          .prop("disabled", true)
          .html('<i class="fas fa-spinner fa-spin"></i> در حال بازیابی...');

        $.ajax({
          url: "/api/backup/restore",
          method: "POST",
          success: function (response) {
            if (response.success) {
              alert(
                "✅ " +
                  response.message +
                  "\nزمان بک‌آپ: " +
                  response.backupTime
              );
              setTimeout(() => window.location.reload(), 1000);
            }
          },
          error: function (xhr) {
            const error = xhr.responseJSON || {};
            alert("❌ خطا: " + (error.message || "خطای سرور"));
            $btn
              .prop("disabled", false)
              .html('<i class="fas fa-undo"></i> بازیابی بک‌آپ');
          },
        });
      }
    });

    // ترمیم سیستم
    $("#repairSystemBtn").on("click", function () {
      if (
        confirm(
          "⚠️ هشدار!\nاین عمل تمامی داده‌ها و تنظیمات را پاک کرده و سیستم را به حالت اولیه بازمی‌گرداند.\nآیا مطمئن هستید؟"
        )
      ) {
        const $btn = $(this);
        $btn
          .prop("disabled", true)
          .html('<i class="fas fa-spinner fa-spin"></i> در حال ترمیم...');

        $.ajax({
          url: "/api/system/repair",
          method: "GET",
          success: function (response) {
            if (response.success) {
              alert("✅ " + response.message);
              setTimeout(() => window.location.reload(), 1000);
            }
          },
          error: function () {
            alert("❌ خطا در ترمیم سیستم");
            $btn
              .prop("disabled", false)
              .html('<i class="fas fa-wrench"></i> ترمیم سیستم');
          },
        });
      }
    });

    // حذف نوبت
    $(document).on("click", ".delete-btn", function () {
      const appointmentId = $(this).data("id");
      const appointmentName = $(this).data("name");

      if (confirm(`آیا از حذف نوبت "${appointmentName}" مطمئن هستید؟`)) {
        const $btn = $(this);
        $btn
          .prop("disabled", true)
          .html('<i class="fas fa-spinner fa-spin"></i> در حال حذف...');

        $.ajax({
          url: `/api/appointments/${appointmentId}`,
          method: "DELETE",
          success: function (response) {
            if (response.success) {
              window.location.reload();
            }
          },
          error: function () {
            alert("❌ خطا در حذف نوبت");
            $btn
              .prop("disabled", false)
              .html('<i class="fas fa-trash"></i> حذف');
          },
        });
      }
    });

    // رفرش صفحه
    $("#reloadPageBtn").on("click", function () {
      window.location.reload();
    });

    // توابع کمکی
    function loadSettings() {
      $.get("/api/settings", function (settings) {
        $("#startHour").val(settings.startHour);
        $("#endHour").val(settings.endHour);
        $("#slotDuration").val(settings.slotDuration);
        $("#maxFutureDays").val(settings.maxFutureDays);
        $("#lunchBreak").prop("checked", settings.lunchBreak);
        $("#lunchStart").val(settings.lunchStart);
        $("#lunchEnd").val(settings.lunchEnd);

        $("#lunchStart, #lunchEnd").prop("disabled", !settings.lunchBreak);
      });
    }

    function loadBackupInfo() {
      $.get("/api/backup/info", function (response) {
        if (response.exists) {
          $("#backupStatus").html(`
                        <div style="background: #E8F5E9; padding: 10px; border-radius: 5px; margin-top: 10px;">
                            <i class="fas fa-check-circle" style="color: #2E7D32;"></i>
                            <strong>آخرین بک‌آپ:</strong> ${response.backupTimePersian}
                        </div>
                    `);
          $("#restoreBackupBtn").show();
        } else {
          $("#backupStatus").html(`
                        <div style="background: #FFF3E0; padding: 10px; border-radius: 5px; margin-top: 10px;">
                            <i class="fas fa-exclamation-triangle" style="color: #F57C00;"></i>
                            <strong>بک‌آپ یافت نشد</strong>
                        </div>
                    `);
          $("#restoreBackupBtn").hide();
        }
      });
    }

    function loadSystemStatus() {
      $.get("/api/system/status", function (response) {
        if (response.success) {
          $("#systemStatus").html(`
                        <div style="background: #E3F2FD; padding: 15px; border-radius: 8px; margin-top: 10px;">
                            <i class="fas fa-info-circle" style="color: #1976D2;"></i>
                            <strong>وضعیت سیستم:</strong><br><br>
                            <div style="display: grid; grid-template-columns: repeat(2, 1fr); gap: 10px;">
                                <div style="background: white; padding: 10px; border-radius: 6px; text-align: center;">
                                    <div style="font-size: 1.5rem; font-weight: bold; color: #2196F3;">${response.totalSlots}</div>
                                    <div style="font-size: 0.85rem; color: #666;">کل نوبت‌ها</div>
                                </div>
                                <div style="background: white; padding: 10px; border-radius: 6px; text-align: center;">
                                    <div style="font-size: 1.5rem; font-weight: bold; color: #4CAF50;">${response.availableSlots}</div>
                                    <div style="font-size: 0.85rem; color: #666;">آزاد</div>
                                </div>
                                <div style="background: white; padding: 10px; border-radius: 6px; text-align: center;">
                                    <div style="font-size: 1.5rem; font-weight: bold; color: #FF9800;">${response.reservedSlots}</div>
                                    <div style="font-size: 0.85rem; color: #666;">رزرو شده</div>
                                </div>
                                <div style="background: white; padding: 10px; border-radius: 6px; text-align: center;">
                                    <div style="font-size: 1.5rem; font-weight: bold; color: #9C27B0;">${response.totalAppointments}</div>
                                    <div style="font-size: 0.85rem; color: #666;">تعداد رزرو</div>
                                </div>
                            </div>
                        </div>
                    `);
        }
      });
    }
  });
}
