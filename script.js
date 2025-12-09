// ================================================================
// 1. منطق الواجهة (إظهار وإخفاء Login / Signup)
// ================================================================
const loginSection = document.getElementById("loginSection");
const signupSection = document.getElementById("signupSection");

function showLogin() {
    if (!loginSection || !signupSection) return;
    loginSection.classList.remove("hidden");
    signupSection.classList.add("hidden");
}

function showSignUp() {
    if (!loginSection || !signupSection) return;
    signupSection.classList.remove("hidden");
    loginSection.classList.add("hidden");
}

// ================================================================
// 2. منطق صفحة الراكب (الخريطة + العناوين المبسطة + الأسعار)
// ================================================================
if (document.body.classList.contains("map-page")) {
    
    // --- إعدادات الخريطة ---
    const RIYADH_CENTER = { lat: 24.7136, lng: 46.6753 };
    const map = L.map("map").setView([RIYADH_CENTER.lat, RIYADH_CENTER.lng], 13);

    L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
        maxZoom: 19,
        attribution: "&copy; OpenStreetMap contributors",
    }).addTo(map);

    // المتغيرات
    let pickupMarker = null;
    let dropoffMarker = null;
    let priceMultiplier = 1; // Economy=1, Standard=1.3, Premium=1.6

    // عناصر HTML
    const pickupInput = document.getElementById("pickupSearchInput");
    const dropoffInput = document.getElementById("dropoffSearchInput");
    
    const distanceSpan = document.getElementById("distanceValue");
    const totalPriceSpan = document.getElementById("totalPriceValue");
    const perRiderSpan = document.getElementById("perRiderPrice");
    const riderCountSelect = document.getElementById("riderCount"); // قائمة عدد الركاب

    // محاولة تحديد موقع المستخدم
    if (navigator.geolocation) {
        navigator.geolocation.getCurrentPosition(
            (pos) => { map.setView([pos.coords.latitude, pos.coords.longitude], 15); },
            () => { map.setView([RIYADH_CENTER.lat, RIYADH_CENTER.lng], 13); }
        );
    }

    // --- 🛠️ دالة سحرية لتبسيط العنوان (Short Name) ---
    function simplifyAddress(data) {
        const addr = data.address;
        let shortName = "";

        // الأولويات: اسم المبنى > اسم الشارع > اسم الحي
        if (addr.building || addr.amenity || addr.tourism || addr.leisure) {
            shortName = addr.building || addr.amenity || addr.tourism || addr.leisure;
        } else if (addr.road) {
            shortName = addr.road;
        } else if (addr.neighbourhood || addr.suburb || addr.district) {
            shortName = addr.neighbourhood || addr.suburb || addr.district;
        } else {
            // إذا ما لقينا شي مفيد، ناخذ أول جزء من الاسم الكامل
            shortName = data.display_name.split(",")[0];
        }
        return shortName;
    }

    // --- 📍 دالة البحث النصي (Geocoding) ---
    async function geocodeAndSet(query, kind) {
        if (!query) return;
        try {
            const url = `https://nominatim.openstreetmap.org/search?format=json&limit=1&q=${encodeURIComponent(query)}&addressdetails=1&countrycodes=sa`;
            const res = await fetch(url, { headers: { "Accept-Language": "en" } }); 
            const data = await res.json();

            if (!data || !data.length) {
                alert("Location not found.");
                return;
            }

            const place = data[0];
            const lat = parseFloat(place.lat);
            const lon = parseFloat(place.lon);
            const simpleName = simplifyAddress(place); // تبسيط الاسم

            map.setView([lat, lon], 15);

            if (kind === "pickup") {
                if (!pickupMarker) pickupMarker = createMarker(lat, lon);
                else pickupMarker.setLatLng([lat, lon]);
                if (pickupInput) pickupInput.value = simpleName;
            } else {
                if (!dropoffMarker) dropoffMarker = createMarker(lat, lon);
                else dropoffMarker.setLatLng([lat, lon]);
                if (dropoffInput) dropoffInput.value = simpleName;
            }
            updateUI();

        } catch (err) {
            console.error(err);
        }
    }

    // --- 🖱️ دالة النقر على الخريطة (Reverse Geocoding) ---
    async function reverseGeocode(lat, lng, inputElement) {
        inputElement.value = "Locating...";
        try {
            const url = `https://nominatim.openstreetmap.org/reverse?format=json&lat=${lat}&lon=${lng}&addressdetails=1`;
            const res = await fetch(url);
            const data = await res.json();

            if (data && data.address) {
                const simpleName = simplifyAddress(data); // تبسيط الاسم
                inputElement.value = simpleName;
            } else {
                inputElement.value = "Selected Location";
            }
        } catch (e) {
            inputElement.value = `${lat.toFixed(4)}, ${lng.toFixed(4)}`; // fallback
        }
    }

    // --- إنشاء الماركر ---
    function createMarker(lat, lng) {
        const marker = L.marker([lat, lng], { draggable: true }).addTo(map);
        // عند سحب الماركر، نحدث الاسم والسعر
        marker.on("dragend", (e) => {
            const { lat, lng } = e.target.getLatLng();
            // نحدد أي حقل نحدث بناءً على المتغير
            if (e.target === pickupMarker && pickupInput) reverseGeocode(lat, lng, pickupInput);
            if (e.target === dropoffMarker && dropoffInput) reverseGeocode(lat, lng, dropoffInput);
            updateUI();
        });
        return marker;
    }

    // --- التفاعل مع النقر على الخريطة ---
    map.on("click", function (e) {
        const { lat, lng } = e.latlng;

        if (!pickupMarker) {
            pickupMarker = createMarker(lat, lng);
            if (pickupInput) reverseGeocode(lat, lng, pickupInput);
        } else if (!dropoffMarker) {
            dropoffMarker = createMarker(lat, lng);
            if (dropoffInput) reverseGeocode(lat, lng, dropoffInput);
        } else {
            // إذا النقطتين موجودة، نحرك نقطة الوصول
            dropoffMarker.setLatLng([lat, lng]);
            if (dropoffInput) reverseGeocode(lat, lng, dropoffInput);
        }
        updateUI();
    });

    // --- الحسابات (مسافة وسعر) ---
    function haversineDistance(lat1, lon1, lat2, lon2) {
        const R = 6371; 
        const dLat = (lat2 - lat1) * Math.PI / 180;
        const dLon = (lon2 - lon1) * Math.PI / 180;
        const a = Math.sin(dLat/2) * Math.sin(dLat/2) +
                  Math.cos(lat1 * Math.PI / 180) * Math.cos(lat2 * Math.PI / 180) * Math.sin(dLon/2) * Math.sin(dLon/2);
        const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1-a));
        return R * c;
    }

    function updateUI() {
        if (pickupMarker && dropoffMarker) {
            const p = pickupMarker.getLatLng();
            const d = dropoffMarker.getLatLng();
            const dist = haversineDistance(p.lat, p.lng, d.lat, d.lng);
            
            // تحديث المسافة
            if (distanceSpan) distanceSpan.textContent = dist.toFixed(2) + " km";

            // حساب السعر الكلي
            const baseFare = 5; 
            const perKm = 1.8;
            const totalFare = (baseFare + (dist * perKm)) * priceMultiplier;
            
            if (totalPriceSpan) totalPriceSpan.textContent = totalFare.toFixed(2) + " SAR";

            // 🔥 حساب السعر للشخص الواحد (Split Fare) 🔥
            const riders = riderCountSelect ? parseInt(riderCountSelect.value) || 1 : 1;
            const splitFare = totalFare / riders;

            // نحدث خانة "لكل راكب"
            if (perRiderSpan) {
                perRiderSpan.textContent = splitFare.toFixed(2) + " SAR";
            }

        } else {
            // تصفير القيم
            if (distanceSpan) distanceSpan.textContent = "-- km";
            if (totalPriceSpan) totalPriceSpan.textContent = "-- SAR";
            if (perRiderSpan) perRiderSpan.textContent = "-- SAR";
        }
    }

    // --- أزرار البحث ---
    const pickupSearchBtn = document.getElementById("pickupSearchBtn");
    const dropoffSearchBtn = document.getElementById("dropoffSearchBtn");

    if (pickupSearchBtn && pickupInput) {
        pickupSearchBtn.addEventListener("click", () => geocodeAndSet(pickupInput.value, "pickup"));
        pickupInput.addEventListener("keydown", (e) => { if(e.key==="Enter") geocodeAndSet(pickupInput.value, "pickup"); });
    }
    if (dropoffSearchBtn && dropoffInput) {
        dropoffSearchBtn.addEventListener("click", () => geocodeAndSet(dropoffInput.value, "dropoff"));
        dropoffInput.addEventListener("keydown", (e) => { if(e.key==="Enter") geocodeAndSet(dropoffInput.value, "dropoff"); });
    }

    // --- تغيير نوع الرحلة ---
    const rideTypes = document.querySelectorAll(".ride-type");
    rideTypes.forEach(btn => {
        btn.addEventListener("click", () => {
            rideTypes.forEach(b => b.classList.remove("active"));
            btn.classList.add("active");
            priceMultiplier = parseFloat(btn.dataset.multiplier);
            updateUI();
        });
    });

    // --- تغيير عدد الركاب (يحدث السعر فوراً) ---
    if (riderCountSelect) {
        riderCountSelect.addEventListener("change", updateUI);
    }
}