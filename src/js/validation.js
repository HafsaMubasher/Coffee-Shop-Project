(function () {
  const {
    EXTRA_SHOT_PRICE,
    MILK_PRICE_DELTA,
    SIZE_PRICE_DELTA,
    TOPPING_OPTIONS,
  } = window.OhoData;

  function formatRupees(amount) {
    return `Rs. ${Math.round(Number(amount) || 0).toLocaleString('en-PK')}`;
  }

  function calculateCustomUnitPrice(basePrice, customization, isFood = false) {
    if (isFood) {
      return Math.max(100, Math.round(Number(basePrice) || 0));
    }
    let total = Number(basePrice) || 0;
    total += SIZE_PRICE_DELTA[customization.size] ?? 0;
    total += MILK_PRICE_DELTA[customization.milkType] ?? 0;
    if (customization.extraShot) {
      total += EXTRA_SHOT_PRICE;
    }
    const toppingsList = window.OhoData.TOPPING_OPTIONS || TOPPING_OPTIONS;
    for (const name of customization.toppings || []) {
      const found = toppingsList.find((t) => t.name === name);
      if (found) total += found.price;
    }
    return Math.max(150, Math.round(total));
  }

  function validateLettersOnlyName(value, label = 'Name') {
    const trimmed = String(value || '').trim();
    if (!trimmed) return `${label} is required.`;
    if (/\d/.test(trimmed)) return `${label} must contain letters only (no digits allowed).`;
    if (!/^[A-Za-z\s]{2,60}$/.test(trimmed)) {
      return `${label} must contain letters and spaces only (2–60 characters).`;
    }
    return null;
  }

  function validateEmail(value) {
    const trimmed = String(value || '').trim();
    if (!trimmed) return 'Email address is required.';
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(trimmed)) {
      return 'Please enter a valid email address (e.g., name@domain.com).';
    }
    return null;
  }

  function checkPasswordRules(password) {
    const val = String(password || '');
    return {
      minLength: val.length >= 8,
      hasUpper: /[A-Z]/.test(val),
      hasLower: /[a-z]/.test(val),
      hasNumber: /[0-9]/.test(val),
      hasSpecial: /[^A-Za-z0-9\s]/.test(val),
    };
  }

  function validatePassword(password) {
    if (!password) return 'Password is required.';
    const r = checkPasswordRules(password);
    if (!r.minLength) return 'Password must be at least 8 characters long.';
    if (!r.hasUpper) return 'Password must include at least one uppercase letter.';
    if (!r.hasLower) return 'Password must include at least one lowercase letter.';
    if (!r.hasNumber) return 'Password must include at least one number.';
    if (!r.hasSpecial) return 'Password must include at least one special character.';
    return null;
  }

  function validatePhone(value) {
    const cleaned = String(value || '').trim();
    if (!cleaned || cleaned === '03') {
      return 'Please enter the remaining 9 digits after 03 (11 digits total).';
    }
    if (!/^03[0-9]{9}$/.test(cleaned)) {
      return 'Phone number must be exactly 11 digits starting with 03 (e.g., 03001234567).';
    }
    return null;
  }

  function validatePostalCode(value) {
    const trimmed = String(value || '').trim();
    if (!trimmed) return 'Postal code is required.';
    if (!/^[0-9]{4,10}$/.test(trimmed)) {
      return 'Postal code must contain 4 to 10 digits only.';
    }
    return null;
  }

  function normalizePhone(value) {
    const digits = String(value || '').replace(/\D/g, '');
    if (digits.startsWith('92') && digits.length === 12) {
      return '0' + digits.slice(2);
    }
    return digits;
  }

  function sanitizePakistaniPhoneInput(rawValue) {
    let digits = String(rawValue || '').replace(/\D/g, '');
    if (digits.startsWith('923') && digits.length >= 3) {
      digits = '0' + digits.slice(2);
    } else if (digits.startsWith('3')) {
      digits = '0' + digits;
    } else if (!digits.startsWith('03')) {
      if (digits.startsWith('0') && digits.length > 1 && digits[1] !== '3') {
        digits = '03' + digits.slice(2);
      } else if (digits === '' || digits === '0') {
        digits = '03';
      } else if (!digits.startsWith('0')) {
        digits = '03' + digits;
      }
    }
    return digits.slice(0, 11);
  }

  function validateUniversityEmail(value) {
    const trimmed = String(value || '').trim().toLowerCase();
    if (!trimmed) return 'University email address is required.';
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(trimmed)) {
      return 'Enter a valid email address.';
    }
    if (!/^[^\s@]+@[^\s@]+\.(edu(\.[a-z]{2,})?|ac\.[a-z]{2,})$/i.test(trimmed)) {
      return 'Please use an official university email ending in .edu, .edu.pk, or .ac.*';
    }
    return null;
  }

  function validateRequiredText(value, label, minLen = 2) {
    const trimmed = String(value || '').trim();
    if (!trimmed) return `${label} is required.`;
    if (trimmed.length < minLen) return `${label} must be at least ${minLen} characters.`;
    return null;
  }

  window.OhoValidation = {
    formatRupees,
    calculateCustomUnitPrice,
    validateLettersOnlyName,
    validateEmail,
    checkPasswordRules,
    validatePassword,
    validatePhone,
    validatePostalCode,
    normalizePhone,
    sanitizePakistaniPhoneInput,
    validateUniversityEmail,
    validateRequiredText,
  };
})();
