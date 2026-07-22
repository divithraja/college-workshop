/* ==========================================
   ResQ AI - Main Application Logic & Engine
   ========================================== */

// --- Global Application State ---
const state = {
    currentUser: null, // Active user session
    view: 'citizen',
    network: 'online', // 'online' or 'offline'
    isSOSActive: false,
    sosLocation: null, // [lat, lng]
    localQueue: [],    // Stores actions queued while offline
    
    // Initial Map Data (Sasurie College of Engineering area coordinates)
    userLocation: [11.2335, 77.4785],
    
    // Database of map entities
    shelters: [
        { id: 's1', name: 'Sasurie Auditorium (Main Shelter)', coords: [11.2340, 77.4770], capacity: '85%', type: 'shelter', desc: 'Equipped with medical tents, food kits, and water generators.' },
        { id: 's2', name: 'Sasurie Girls Hostel (Relief Camp B)', coords: [11.2315, 77.4795], capacity: '60%', type: 'shelter', desc: 'Safe shelter focusing on women, children, and elderly care.' }
    ],
    hospitals: [
        { id: 'h1', name: 'Vijayamangalam Emergency GH', coords: [11.2280, 77.4850], capacity: 'High Load', type: 'hospital' }
    ],
    teams: [
        { id: 't1', name: 'Rescue Team Alpha', coords: [11.2380, 77.4700], status: 'Standby', type: 'team' },
        { id: 't2', name: 'Medical Rescue Beta', coords: [11.2300, 77.4820], status: 'Active', type: 'team' }
    ],
    victims: [
        { id: 'v1', name: 'Ramachandran', age: 68, medical: 'Asthma/Needs Oxygen', severity: 'High', type: 'victim', coords: [11.2355, 77.4750], score: 92, status: 'Pending', timestamp: '12:15 PM' },
        { id: 'v2', name: 'Priya & family', age: 34, medical: 'None', severity: 'Medium', type: 'victim', coords: [11.2300, 77.4720], score: 65, status: 'Pending', timestamp: '12:18 PM' },
        { id: 'v3', name: 'Suresh Kumar', age: 23, medical: 'Sprained Ankle', severity: 'Low', type: 'victim', coords: [11.2315, 77.4815], score: 45, status: 'In Progress', assignedVol: 'Logistics Volunteer', timestamp: '12:05 PM' }
    ],
    damageReports: [],
    
    // Volunteers
    volunteers: [
        { id: 'vol1', name: 'Dr. Arun Prasath', skill: 'First Aid & Medical', status: 'Active', task: 'Deploy to Sasurie Auditorium' },
        { id: 'vol2', name: 'Karthik Raja', skill: 'Search & Rescue', status: 'Active', task: 'Clear path to Hostels' },
        { id: 'vol3', name: 'Soundarya M', skill: 'Logistics & Delivery', status: 'Active', task: 'Deliver Rations to Camp B' }
    ],
    activeVolunteer: null, // Current user registered volunteer
    
    // Inventory
    inventory: {
        rations: 650,
        medical: 120,
        water: 900,
        tents: 80
    }
};

// Leaflet Map Variables
let map = null;
let markerGroup = null;
let activeEvacuationRoute = null;
let sosTimeout = null;
let sosCounterInterval = null;

// Mock database of registered users
const defaultUsers = [
    { email: 'citizen@resq.org', password: 'citizen123', name: 'Ramesh Kumar', role: 'citizen' },
    { email: 'admin@resq.org', password: 'admin123', name: 'Commander Nathan', role: 'admin' }
];

// --- Initialize App ---
document.addEventListener("DOMContentLoaded", () => {
    initMockUsers();
    loadFromLocalStorage();
    initMap();
    checkAuthSession();
    setupNetworkStatus();
    
    // Trigger simulated alerts ticker shifting
    startAlertsTicker();
    
    // Check if geolocation is available to prompt user early
    if (navigator.geolocation) {
        navigator.geolocation.getCurrentPosition(position => {
            state.userLocation = [position.coords.latitude, position.coords.longitude];
            if (map) {
                map.setView(state.userLocation, 15);
            }
        }, error => {
            console.log("GPS Location Denied, using mock location Vijayamangalam campus.");
        });
    }
});

function initMockUsers() {
    if (!localStorage.getItem('resq_registered_users')) {
        localStorage.setItem('resq_registered_users', JSON.stringify(defaultUsers));
    }
}

// --- Local Storage and Sync Management ---
function saveToLocalStorage() {
    localStorage.setItem('resq_ai_state', JSON.stringify({
        currentUser: state.currentUser,
        victims: state.victims,
        volunteers: state.volunteers,
        activeVolunteer: state.activeVolunteer,
        inventory: state.inventory,
        localQueue: state.localQueue,
        damageReports: state.damageReports
    }));
}

function loadFromLocalStorage() {
    const saved = localStorage.getItem('resq_ai_state');
    if (saved) {
        try {
            const data = JSON.parse(saved);
            state.currentUser = data.currentUser || null;
            state.victims = data.victims || state.victims;
            state.volunteers = data.volunteers || state.volunteers;
            state.activeVolunteer = data.activeVolunteer || null;
            state.inventory = data.inventory || state.inventory;
            state.localQueue = data.localQueue || [];
            state.damageReports = data.damageReports || [];
        } catch (e) {
            console.error("Error loading localStorage", e);
        }
    }
}

// --- View Router ---
function switchView(viewName) {
    if (viewName === 'admin' && (!state.currentUser || state.currentUser.role !== 'admin')) {
        showSuccessNotification("Access Denied: Command Center requires Emergency Responder access.");
        return;
    }
    state.view = viewName;
    
    // Update button styling
    document.getElementById("btn-citizen").classList.toggle("active", viewName === 'citizen');
    document.getElementById("btn-admin").classList.toggle("active", viewName === 'admin');
    
    // Update active view visibility
    document.getElementById("view-citizen").classList.toggle("active-view", viewName === 'citizen');
    document.getElementById("view-admin").classList.toggle("active-view", viewName === 'admin');
    
    renderAll();
    
    // Leaflet map refresh when changing view grids to fix size glitches
    if (map) {
        setTimeout(() => { map.invalidateSize(); }, 200);
    }
}

// --- Network Connectivity Simulation ---
function setupNetworkStatus() {
    // Sync browser's actual connection state as starter
    if (!navigator.onLine) {
        toggleNetwork(false);
    }
}

function toggleNetwork(forceState) {
    const isOnline = forceState !== undefined ? forceState : (state.network === 'offline');
    state.network = isOnline ? 'online' : 'offline';
    
    const netBtn = document.getElementById("network-toggle");
    const offlineToast = document.getElementById("offline-toast");
    
    if (state.network === 'online') {
        netBtn.className = "network-btn online";
        netBtn.innerHTML = '<i class="fa-solid fa-wifi"></i> <span>Online</span>';
        offlineToast.classList.add("hidden");
        
        // If there are queued items, sync them
        if (state.localQueue.length > 0) {
            runSyncProgress();
        }
    } else {
        netBtn.className = "network-btn offline";
        netBtn.innerHTML = '<i class="fa-solid fa-plane"></i> <span>Offline</span>';
        offlineToast.classList.remove("hidden");
        setTimeout(() => { offlineToast.classList.add("hidden"); }, 4000);
    }
}

function runSyncProgress() {
    const banner = document.getElementById("sync-banner");
    const progress = document.getElementById("sync-progress");
    banner.classList.remove("hidden");
    
    let pct = 0;
    progress.style.width = '0%';
    
    const interval = setInterval(() => {
        pct += 5;
        progress.style.width = `${pct}%`;
        
        if (pct >= 100) {
            clearInterval(interval);
            
            // Execute all items in offline queue
            while (state.localQueue.length > 0) {
                const item = state.localQueue.shift();
                if (item.type === 'sos') {
                    // Push SOS to victims array
                    state.victims.unshift(item.data);
                } else if (item.type === 'volunteer') {
                    state.volunteers.unshift(item.data);
                } else if (item.type === 'report') {
                    state.damageReports.unshift(item.data);
                    // Generate a victim entry demanding support
                    state.victims.unshift({
                        id: 'v_' + Date.now(),
                        name: 'Inspection Spot',
                        age: 30,
                        medical: 'Debris blockage check needed',
                        severity: item.data.severity,
                        type: 'victim',
                        coords: item.data.coords,
                        score: item.data.severity === 'High' ? 80 : (item.data.severity === 'Medium' ? 50 : 30),
                        status: 'Pending',
                        timestamp: 'Sync (' + new Date().toLocaleTimeString([], {hour: '2-digit', minute:'2-digit'}) + ')'
                    });
                }
            }
            
            saveToLocalStorage();
            renderAll();
            
            setTimeout(() => {
                banner.classList.add("hidden");
                // Notify user
                showSuccessNotification("Synchronization complete. " + state.victims.filter(v => v.status === 'Pending').length + " rescues updated.");
            }, 500);
        }
    }, 100);
}

function showSuccessNotification(msg) {
    const toast = document.createElement("div");
    toast.className = "offline-toast";
    toast.style.background = "var(--color-success)";
    toast.innerHTML = `<i class="fa-solid fa-circle-check"></i> <span>${msg}</span>`;
    document.body.appendChild(toast);
    setTimeout(() => { toast.remove(); }, 3500);
}

// --- Dynamic Alerts Banner Loop ---
function startAlertsTicker() {
    const ticker = document.querySelector('.ticker-content');
    // Basic duplication for infinite scroll effect
    if (ticker) {
        const copy = ticker.innerHTML;
        ticker.innerHTML = copy + " &nbsp;&nbsp;|&nbsp;&nbsp; " + copy + " &nbsp;&nbsp;|&nbsp;&nbsp; " + copy;
    }
}

// --- SOS Controller ---
function startSOSCountdown() {
    if (state.isSOSActive) return;
    
    const sosBtn = document.getElementById("sos-btn");
    const sosTimer = document.getElementById("sos-timer");
    
    sosBtn.classList.add("sos-arming");
    sosTimer.classList.remove("hidden");
    
    let count = 3;
    sosTimer.innerText = count;
    playBeepSound(400, 100);
    
    sosCounterInterval = setInterval(() => {
        count--;
        if (count > 0) {
            sosTimer.innerText = count;
            playBeepSound(400 + (3 - count) * 100, 120);
        } else {
            clearInterval(sosCounterInterval);
            triggerSOSAlert();
        }
    }, 1000);
}

function cancelSOSCountdown() {
    const sosBtn = document.getElementById("sos-btn");
    const sosTimer = document.getElementById("sos-timer");
    
    if (sosCounterInterval) {
        clearInterval(sosCounterInterval);
        sosCounterInterval = null;
    }
    
    sosBtn.classList.remove("sos-arming");
    sosTimer.classList.add("hidden");
}

function triggerSOSAlert() {
    cancelSOSCountdown();
    state.isSOSActive = true;
    
    // Play loud siren beep
    playBeepSound(800, 500);
    setTimeout(() => playBeepSound(600, 500), 500);
    
    document.getElementById("sos-btn").classList.add("hidden");
    document.getElementById("sos-status-panel").classList.remove("hidden");
    document.getElementById("sos-status-val").className = "value text-danger";
    document.getElementById("sos-status-val").innerHTML = '<i class="fa-solid fa-circle-exclamation animate-pulse"></i> SOS Active - Dispatching';
    document.getElementById("sos-coords-val").innerText = "Searching GPS coordinates...";
    
    if (navigator.geolocation) {
        navigator.geolocation.getCurrentPosition(position => {
            state.sosLocation = [position.coords.latitude, position.coords.longitude];
            state.userLocation = state.sosLocation;
            finalizeSOS(state.sosLocation);
        }, error => {
            // Fallback mock coordinates near SCE Tiruppur
            state.sosLocation = [
                11.2335 + (Math.random() - 0.5) * 0.005, 
                77.4785 + (Math.random() - 0.5) * 0.005
            ];
            state.userLocation = state.sosLocation;
            finalizeSOS(state.sosLocation);
        });
    } else {
        state.sosLocation = [11.2335, 77.4785];
        state.userLocation = state.sosLocation;
        finalizeSOS(state.sosLocation);
    }
}

function finalizeSOS(coords) {
    document.getElementById("sos-coords-val").innerText = `${coords[0].toFixed(5)}, ${coords[1].toFixed(5)}`;
    
    // Create new SOS victim entry
    const newSOS = {
        id: 'sos_' + Date.now(),
        name: 'Citizen SOS (Urgent)',
        age: 32,
        medical: 'Emergency rescue needed immediately',
        severity: 'High',
        type: 'victim',
        coords: coords,
        score: 95,
        status: 'Pending',
        timestamp: new Date().toLocaleTimeString([], {hour: '2-digit', minute:'2-digit'})
    };
    
    if (state.network === 'online') {
        state.victims.unshift(newSOS);
        saveToLocalStorage();
        renderAll();
        showSuccessNotification("Emergency responders alerted with your live location.");
    } else {
        // Queue SOS locally
        state.localQueue.push({ type: 'sos', data: newSOS });
        saveToLocalStorage();
        document.getElementById("sos-status-val").className = "value text-warning";
        document.getElementById("sos-status-val").innerHTML = '<i class="fa-solid fa-cloud-arrow-down"></i> Queued (Offline)';
        showSuccessNotification("Network offline. SOS saved locally and will sync instantly upon connection.");
    }
}

function cancelSOSRequest() {
    state.isSOSActive = false;
    document.getElementById("sos-btn").classList.remove("hidden");
    document.getElementById("sos-status-panel").classList.add("hidden");
    
    // Delete last SOS if exists in local lists
    state.victims = state.victims.filter(v => !v.id.toString().startsWith('sos_'));
    state.localQueue = state.localQueue.filter(item => !(item.type === 'sos' && item.data.id.toString().startsWith('sos_')));
    
    saveToLocalStorage();
    renderAll();
    showSuccessNotification("SOS request cancelled.");
}

// Custom Web Audio siren simulator (no assets required)
function playBeepSound(frequency, duration) {
    try {
        const audioCtx = new (window.AudioContext || window.webkitAudioContext)();
        const oscillator = audioCtx.createOscillator();
        const gainNode = audioCtx.createGain();
        
        oscillator.type = 'sine';
        oscillator.frequency.value = frequency;
        gainNode.gain.setValueAtTime(0.3, audioCtx.currentTime);
        gainNode.gain.exponentialRampToValueAtTime(0.01, audioCtx.currentTime + duration / 1000);
        
        oscillator.connect(gainNode);
        gainNode.connect(audioCtx.destination);
        
        oscillator.start();
        oscillator.stop(audioCtx.currentTime + duration / 1000);
    } catch(e) {
        console.log("Audio simulation blocked by user interaction restrictions", e);
    }
}

// --- AI Damage Assessment ---
function triggerFileInput() {
    document.getElementById("file-input").click();
}

function handleDragOver(e) {
    e.preventDefault();
    document.getElementById("drop-zone").classList.add("dragover");
}

function handleDragLeave(e) {
    e.preventDefault();
    document.getElementById("drop-zone").classList.remove("dragover");
}

function handleDrop(e) {
    e.preventDefault();
    document.getElementById("drop-zone").classList.remove("dragover");
    
    if (e.dataTransfer.files && e.dataTransfer.files[0]) {
        processUploadedFile(e.dataTransfer.files[0]);
    }
}

function handleFileSelect(e) {
    if (e.target.files && e.target.files[0]) {
        processUploadedFile(e.target.files[0]);
    }
}

function processUploadedFile(file) {
    const reader = new FileReader();
    reader.onload = function(e) {
        // Show assessment panels
        document.getElementById("drop-zone").classList.add("hidden");
        document.getElementById("analysis-panel").classList.remove("hidden");
        document.getElementById("uploaded-preview").src = e.target.result;
        
        // Start scanner animation trigger
        runAIAssessmentSimulation(file.name);
    }
    reader.readAsDataURL(file);
}

function runAIAssessmentSimulation(filename) {
    document.getElementById("analysis-loader").classList.remove("hidden");
    document.getElementById("analysis-results").classList.add("hidden");
    
    // Simulate AI computing parameters
    setTimeout(() => {
        document.getElementById("analysis-loader").classList.add("hidden");
        document.getElementById("analysis-results").classList.remove("hidden");
        
        // Custom dynamic classification based on filenames/random
        let classification = {
            type: "Debris blockage / Obstruction",
            severity: "Medium",
            confidence: "88.4%",
            desc: "Pathway blocked by fallen tree and light poles. Rescuers might need chainsaw equipment to pass.",
            badgeClass: "badge-warning"
        };
        
        const nameLower = filename.toLowerCase();
        if (nameLower.includes('flood') || nameLower.includes('water') || nameLower.includes('rain')) {
            classification = {
                type: "Flooding / Structural Water Log",
                severity: "High",
                confidence: "95.6%",
                desc: "Severe ground level flooding. Inundation depth estimated at 1.2m. High risk of foundation damage.",
                badgeClass: "badge-danger"
            };
        } else if (nameLower.includes('fire') || nameLower.includes('smoke') || nameLower.includes('burn')) {
            classification = {
                type: "Active Fire / Structural Collapse",
                severity: "High",
                confidence: "98.2%",
                desc: "Smoke plume and combustion signatures detected. High fire spread hazard. Evacuate zone.",
                badgeClass: "badge-danger"
            };
        } else if (nameLower.includes('crack') || nameLower.includes('wall') || nameLower.includes('damage')) {
            classification = {
                type: "Concrete Crack / Structural Integrity Fail",
                severity: "High",
                confidence: "91.5%",
                desc: "Major shear wall fracture identified. Risk of building collapse under load. Evacuate immediately.",
                badgeClass: "badge-danger"
            };
        } else if (Math.random() > 0.6) {
            classification = {
                type: "Flooding & Water Damage",
                severity: "High",
                confidence: "92.3%",
                desc: "Water level is rising rapidly. High hazard level identified for structural collapse and electricity leakage.",
                badgeClass: "badge-danger"
            };
        } else if (Math.random() > 0.3) {
            classification = {
                type: "Debris Blockage",
                severity: "Medium",
                confidence: "87.0%",
                desc: "Debris blockages obstructing safe evacuation pathways. Emergency responders notified.",
                badgeClass: "badge-warning"
            };
        } else {
            classification = {
                type: "Minor Debris & Access Block",
                severity: "Low",
                confidence: "81.2%",
                desc: "Minor obstruction. Path is walkable with safety caution. No emergency rescue team needed.",
                badgeClass: "badge-success"
            };
        }
        
        // Bind report elements
        document.getElementById("ai-severity-badge").innerText = classification.severity + " Severity";
        document.getElementById("ai-severity-badge").className = `badge ${classification.badgeClass}`;
        document.getElementById("ai-disaster-type").innerText = classification.type;
        document.getElementById("ai-confidence").innerText = classification.confidence;
        document.getElementById("ai-assessment-text").innerText = classification.desc;
        
        // Cache report parameters on preview element
        document.getElementById("uploaded-preview").dataset.type = classification.type;
        document.getElementById("uploaded-preview").dataset.severity = classification.severity;
        document.getElementById("uploaded-preview").dataset.desc = classification.desc;
    }, 2500);
}

function reportAIAssessmentToRescue() {
    const preview = document.getElementById("uploaded-preview");
    const reportData = {
        id: 'rep_' + Date.now(),
        type: preview.dataset.type,
        severity: preview.dataset.severity,
        desc: preview.dataset.desc,
        coords: state.userLocation,
        timestamp: new Date().toLocaleTimeString([], {hour: '2-digit', minute:'2-digit'})
    };
    
    if (state.network === 'online') {
        state.damageReports.unshift(reportData);
        // Create an inspection request ticket in Admin Table
        state.victims.unshift({
            id: 'v_rep_' + Date.now(),
            name: `AI Inspection - ${reportData.type}`,
            age: 0,
            medical: reportData.desc,
            severity: reportData.severity,
            type: 'victim',
            coords: reportData.coords,
            score: reportData.severity === 'High' ? 75 : (reportData.severity === 'Medium' ? 45 : 20),
            status: 'Pending',
            timestamp: reportData.timestamp
        });
        
        saveToLocalStorage();
        renderAll();
        showSuccessNotification("AI Assessment uploaded and dispatched to rescuers.");
    } else {
        state.localQueue.push({ type: 'report', data: reportData });
        saveToLocalStorage();
        showSuccessNotification("Offline: AI assessment queued. Syncing automatically later.");
    }
    
    // Clear damage assessment panel to baseline
    document.getElementById("analysis-panel").classList.add("hidden");
    document.getElementById("drop-zone").classList.remove("hidden");
    document.getElementById("file-input").value = "";
}

// --- AI Chatbot Assistant Module ---
const chatbotKnowledge = {
    en: {
        welcome: "Hello, I am ResQ AI. I can guide you through first-aid, help find shelters, or explain safety guidelines. What is your emergency?",
        burn: "First Aid for Burns:\n1. Cool the burn immediately with cool running water for 10-20 minutes.\n2. Do NOT apply ice, butter, or ointments.\n3. Cover with clean plastic wrap or sterile bandage.\n4. Call emergency responders if it bubbles or chars.",
        flood: "Flood Safety Instructions:\n1. Climb to the highest floor or elevated structures immediately.\n2. Do NOT wade through flowing floodwaters (as shallow as 6 inches can sweep a person).\n3. Cut off mains electricity to avoid shock.\n4. Stand by for relief teams and signal for help.",
        shelter: "Nearest Shelters:\n1. Sasurie Auditorium: Open, capacity at 85%.\n2. Sasurie Girls Hostel Camp: Open, capacity at 60%.\nYou can calculate your safe evacuation route using the button below the map.",
        fallback: "Understood. The rescue dispatch team has been notified of conditions in your area. For medical urgencies, apply compression on wounds and breathe slowly."
    },
    es: {
        welcome: "Hola, soy ResQ AI. Puedo guiarlo en primeros auxilios, ayudarlo a encontrar refugios o explicarle pautas de seguridad. ¿Cuál es su emergencia?",
        burn: "Primeros auxilios para quemaduras:\n1. Enfríe la quemadura con agua corriente fría durante 10 a 20 minutos.\n2. NO aplique hielo, mantequilla o ungüentos.\n3. Cubra con film plástico limpio o vendaje estéril.\n4. Llame a emergencias si tiene ampollas o está carbonizada.",
        flood: "Instrucciones de seguridad en inundaciones:\n1. Suba al piso más alto o a zonas elevadas inmediatamente.\n2. NO camine por aguas de inundación en movimiento.\n3. Desconecte la electricidad principal.\n4. Espere la llegada de los equipos de rescate.",
        shelter: "Refugios cercanos:\n1. Auditorio Sasurie: Abierto, capacidad al 85%.\n2. Albergue de niñas de Sasurie: Abierto, capacidad al 60%.\nUse el botón del mapa para calcular la ruta de evacuación.",
        fallback: "Entendido. El equipo de despacho de rescates ha sido notificado. Si hay urgencias médicas, aplique presión en las heridas."
    },
    hi: {
        welcome: "नमस्ते, मैं ResQ AI हूँ। मैं आपको प्राथमिक चिकित्सा, आश्रय खोजने और आपातकालीन सुरक्षा निर्देश दे सकता हूँ। आपकी क्या समस्या है?",
        burn: "जलने पर प्राथमिक चिकित्सा:\n1. जले हुए स्थान पर तुरंत 10-20 मिनट के लिए बहता हुआ ठंडा पानी डालें।\n2. बर्फ, मक्खन या कोई मलहम न लगाएं।\n3. साफ प्लास्टिक रैप या बाँझ पट्टी से ढकें।\n4. फफोले पड़ने पर तुरंत डॉक्टर से संपर्क करें।",
        flood: "बाढ़ सुरक्षा निर्देश:\n1. तुरंत सबसे ऊंची मंजिल या ऊंचे स्थान पर चढ़ें।\n2. बहते पानी में चलने की कोशिश न करें (6 इंच का पानी भी बहा सकता है)।\n3. बिजली का मेन स्विच बंद कर दें।\n4. बचाव दल का इंतजार करें और मदद के लिए संकेत दें।",
        shelter: "निकटतम राहत शिविर:\n1. ससुरी ऑडिटोरियम: खुला है, क्षमता 85%.\n2. ससुरी गर्ल्स हॉस्टल शिविर: खुला है, क्षमता 60%.\nनक्शे के नीचे दिए गए बटन से सुरक्षित रास्ता खोजें।",
        fallback: "समझ गया। आपके क्षेत्र की स्थिति के बारे में राहत नियंत्रण कक्ष को सूचित कर दिया गया है। घायलों पर पट्टी बांधें।"
    },
    fr: {
        welcome: "Bonjour, je suis ResQ AI. Je peux vous guider pour les premiers secours, trouver un abri ou expliquer les consignes de sécurité. Quelle est votre urgence?",
        burn: "Premiers secours pour brûlures:\n1. Refroidir immédiatement la brûlure sous l'eau froide pendant 10 à 20 minutes.\n2. Ne pas appliquer de glace, de beurre ou de pommade.\n3. Couvrir d'un film plastique propre.\n4. Appeler les urgences si des cloques apparaissent.",
        flood: "Consignes en cas d'inondation:\n1. Montez immédiatement à l'étage le plus élevé.\n2. Ne traversez pas les eaux en mouvement.\n3. Coupez le disjoncteur général d'électricité.\n4. Attendez les secours et signalez votre présence.",
        shelter: "Abris les plus proches:\n1. Auditorium Sasurie: Ouvert (85%).\n2. Dortoir filles Sasurie: Ouvert (60%).\nCalculez votre itinéraire sur la carte ci-dessous.",
        fallback: "Reçu. Le centre de coordination des secours a été alerté. Pour toute blessure, appliquez une compression."
    }
};

function changeChatbotLanguage() {
    const lang = document.getElementById("chatbot-lang").value;
    const messagesContainer = document.getElementById("chat-messages");
    
    // Reset welcome message in selected language
    messagesContainer.innerHTML = `
        <div class="message assistant">
            <div class="message-bubble">
                ${chatbotKnowledge[lang].welcome}
            </div>
        </div>
    `;
}

function handleChatKeyDown(e) {
    if (e.key === 'Enter') {
        sendChatMessage();
    }
}

function sendQuickMessage(text) {
    document.getElementById("chat-input").value = text;
    sendChatMessage();
}

function sendChatMessage() {
    const input = document.getElementById("chat-input");
    const query = input.value.trim();
    if (!query) return;
    
    const messagesContainer = document.getElementById("chat-messages");
    const lang = document.getElementById("chatbot-lang").value;
    
    // 1. Append User Bubble
    const userMsg = document.createElement("div");
    userMsg.className = "message user";
    userMsg.innerHTML = `<div class="message-bubble">${query}</div>`;
    messagesContainer.appendChild(userMsg);
    
    // Clear Input and Scroll
    input.value = "";
    messagesContainer.scrollTop = messagesContainer.scrollHeight;
    
    // 2. Generate Simulated Response
    setTimeout(() => {
        let answer = chatbotKnowledge[lang].fallback;
        const qLower = query.toLowerCase();
        
        if (qLower.includes('burn') || qLower.includes('quemadur') || qLower.includes('जल') || qLower.includes('brûl')) {
            answer = chatbotKnowledge[lang].burn;
        } else if (qLower.includes('flood') || qLower.includes('inundac') || qLower.includes('बाढ़') || qLower.includes('inond')) {
            answer = chatbotKnowledge[lang].flood;
        } else if (qLower.includes('shelter') || qLower.includes('refugio') || qLower.includes('आश्रय') || qLower.includes('abri') || qLower.includes('camp')) {
            answer = chatbotKnowledge[lang].shelter;
        }
        
        const aiMsg = document.createElement("div");
        aiMsg.className = "message assistant";
        aiMsg.innerHTML = `<div class="message-bubble">${answer.replace(/\n/g, '<br>')}</div>`;
        messagesContainer.appendChild(aiMsg);
        
        // Scroll to bottom
        messagesContainer.scrollTop = messagesContainer.scrollHeight;
        
        // Beep indicator
        playBeepSound(650, 80);
    }, 800);
}

// --- Volunteer Module ---
function registerVolunteer(e) {
    e.preventDefault();
    const name = document.getElementById("vol-name").value.trim();
    const specialty = document.getElementById("vol-specialty").value;
    if (!name) return;
    
    const newVol = {
        id: 'vol_' + Date.now(),
        name: name,
        skill: specialty,
        status: 'Active',
        task: 'Waiting for rescue control command'
    };
    
    state.activeVolunteer = newVol;
    
    if (state.network === 'online') {
        state.volunteers.unshift(newVol);
        saveToLocalStorage();
        renderAll();
        showSuccessNotification("Thank you! You are now registered as an active volunteer.");
    } else {
        state.localQueue.push({ type: 'volunteer', data: newVol });
        saveToLocalStorage();
        
        // Force offline registration UI display
        document.getElementById("volunteer-registration").classList.add("hidden");
        document.getElementById("volunteer-dashboard").classList.remove("hidden");
        document.getElementById("active-vol-name").innerText = newVol.name;
        document.getElementById("active-vol-spec").innerText = newVol.skill;
        
        const volTaskList = document.getElementById("vol-task-list");
        volTaskList.innerHTML = `
            <div class="vol-task-card">
                <h6>Standby Status</h6>
                <p>Task assignment queued. Ready to sync online.</p>
            </div>
        `;
        showSuccessNotification("Offline: Volunteer registration queued locally.");
    }
}

function unregisterVolunteer() {
    if (state.activeVolunteer) {
        const id = state.activeVolunteer.id;
        state.volunteers = state.volunteers.filter(v => v.id !== id);
        state.activeVolunteer = null;
        
        saveToLocalStorage();
        renderAll();
        showSuccessNotification("Volunteer status disabled.");
    }
}

function completeVolunteerTask(taskId) {
    // Complete volunteer task
    if (state.activeVolunteer) {
        state.activeVolunteer.task = 'Completed (Standby)';
    }
    
    // Find volunteer in global list and set task completion
    state.volunteers.forEach(v => {
        if (v.id === state.activeVolunteer.id) {
            v.task = 'Completed (Standby)';
        }
    });
    
    // Find if the task belongs to a victim rescue spot and mark resolved
    const index = state.victims.findIndex(v => v.assignedVol === state.activeVolunteer.name);
    if (index !== -1) {
        state.victims[index].status = 'Resolved';
        // Resource deduction simulation
        state.inventory.rations = Math.max(0, state.inventory.rations - 2);
        state.inventory.water = Math.max(0, state.inventory.water - 5);
    }
    
    saveToLocalStorage();
    renderAll();
    showSuccessNotification("Task marked as completed. Relief control informed.");
}

// --- Admin Commands ---
function dispatchRescueTeam(victimId) {
    const victim = state.victims.find(v => v.id === victimId);
    if (!victim) return;
    
    victim.status = 'In Progress';
    
    // Select standby team to animate on map
    const standbyTeam = state.teams.find(t => t.status === 'Standby');
    if (standbyTeam) {
        standbyTeam.status = 'Active';
        // Simulate team moving to victim on map over 5 seconds
        simulateTeamMovement(standbyTeam, victim);
    }
    
    saveToLocalStorage();
    renderAll();
    showSuccessNotification(`Dispatched rescue team to ${victim.name}.`);
}

function simulateTeamMovement(team, victim) {
    const startCoords = [...team.coords];
    const endCoords = [...victim.coords];
    const steps = 30;
    let step = 0;
    
    const interval = setInterval(() => {
        step++;
        const lat = startCoords[0] + (endCoords[0] - startCoords[0]) * (step / steps);
        const lng = startCoords[1] + (endCoords[1] - startCoords[1]) * (step / steps);
        team.coords = [lat, lng];
        
        if (step >= steps) {
            clearInterval(interval);
            team.status = 'Standby';
            victim.status = 'Resolved';
            
            // Consume materials
            state.inventory.rations = Math.max(0, state.inventory.rations - 5);
            state.inventory.medical = Math.max(0, state.inventory.medical - 3);
            state.inventory.water = Math.max(0, state.inventory.water - 10);
            
            saveToLocalStorage();
            renderAll();
            showSuccessNotification(`Rescue completed at ${victim.name}'s location.`);
        } else {
            // Update map view dynamically
            renderMap();
        }
    }, 150);
}

function assignVolunteerToVictim(victimId, volId) {
    const victim = state.victims.find(v => v.id === victimId);
    const volunteer = state.volunteers.find(v => v.id === volId);
    if (!victim || !volunteer) return;
    
    victim.status = 'In Progress';
    victim.assignedVol = volunteer.name;
    
    const taskDesc = `Deliver critical supplies to ${victim.name} (Priority Score: ${victim.score})`;
    volunteer.task = taskDesc;
    
    // Sync current active volunteer if applicable
    if (state.activeVolunteer && state.activeVolunteer.id === volunteer.id) {
        state.activeVolunteer.task = taskDesc;
    }
    
    saveToLocalStorage();
    renderAll();
    showSuccessNotification(`Assigned volunteer ${volunteer.name} to ${victim.name}.`);
}

function resolveIncident(victimId) {
    const victim = state.victims.find(v => v.id === victimId);
    if (victim) {
        victim.status = 'Resolved';
        saveToLocalStorage();
        renderAll();
        showSuccessNotification(`Incident at ${victim.name} resolved.`);
    }
}

function restockInventory() {
    state.inventory.rations = 1000;
    state.inventory.medical = 500;
    state.inventory.water = 1500;
    state.inventory.tents = 400;
    
    saveToLocalStorage();
    renderAll();
    showSuccessNotification("All relief inventory levels restocked to maximum capacity.");
}

// --- Evacuation Route Calculation (Leaflet Polylines) ---
function findEvacuationRoute() {
    if (!map) return;
    
    // Find nearest shelter
    let nearestShelter = state.shelters[0];
    let minDistance = Infinity;
    
    state.shelters.forEach(shelter => {
        const dist = Math.sqrt(
            Math.pow(state.userLocation[0] - shelter.coords[0], 2) + 
            Math.pow(state.userLocation[1] - shelter.coords[1], 2)
        );
        if (dist < minDistance) {
            minDistance = dist;
            nearestShelter = shelter;
        }
    });
    
    // Remove previous path
    if (activeEvacuationRoute) {
        map.removeLayer(activeEvacuationRoute);
    }
    
    // Generate route points (adding minor bends for realistic look)
    const points = [
        state.userLocation,
        [state.userLocation[0] + (nearestShelter.coords[0] - state.userLocation[0]) * 0.4 + 0.0005, state.userLocation[1] + (nearestShelter.coords[1] - state.userLocation[1]) * 0.4 - 0.0005],
        [state.userLocation[0] + (nearestShelter.coords[0] - state.userLocation[0]) * 0.7 - 0.0003, state.userLocation[1] + (nearestShelter.coords[1] - state.userLocation[1]) * 0.7 + 0.0004],
        nearestShelter.coords
    ];
    
    activeEvacuationRoute = L.polyline(points, {
        color: 'var(--color-primary)',
        weight: 6,
        opacity: 0.9,
        dashArray: '10, 10',
        lineCap: 'round',
        lineJoin: 'round'
    }).addTo(map);
    
    map.fitBounds(activeEvacuationRoute.getBounds(), { padding: [50, 50] });
    
    // Pop up details
    const distanceMeters = Math.round(minDistance * 111000); // 1 degree lat is ~111km
    const durationMins = Math.round(distanceMeters / 80); // ~5km/h walking speed is ~83m/min
    
    const pNode = L.popup()
        .setLatLng(nearestShelter.coords)
        .setContent(`
            <div style="font-family: var(--font-body); padding: 5px;">
                <h4 style="color: var(--color-success); margin-bottom: 3px;"><i class="fa-solid fa-person-shelter"></i> Evacuation Route Found</h4>
                <p style="font-size: 0.8rem; margin: 0;">Nearest: <strong>${nearestShelter.name}</strong></p>
                <p style="font-size: 0.8rem; margin: 2px 0 0 0;">Distance: <strong>${distanceMeters} meters</strong> (${durationMins} min walk)</p>
            </div>
        `)
        .openOn(map);
        
    showSuccessNotification(`Evacuation route calculated. Walk distance: ${distanceMeters}m`);
}

function resetMapPosition() {
    if (map) {
        map.setView(state.userLocation, 15);
    }
}

// --- Leaflet Map Render Engine ---
function initMap() {
    if (map) return;
    
    map = L.map('map', {
        zoomControl: false,
        attributionControl: false
    }).setView(state.userLocation, 15);
    
    // Add dark theme container class to map object
    document.getElementById("map").classList.add("dark-map");
    
    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
        maxZoom: 19
    }).addTo(map);
    
    markerGroup = L.layerGroup().addTo(map);
    
    renderMap();
}

function renderMap() {
    if (!markerGroup) return;
    markerGroup.clearLayers();
    
    // Toggle active markers from filters
    const showVictims = document.getElementById("layer-victims").checked;
    const showShelters = document.getElementById("layer-shelters").checked;
    const showTeams = document.getElementById("layer-teams").checked;
    
    // Define Custom SVG Marker HTML Generators
    const createMarkerHtml = (iconClass, color, size = 30) => {
        return `<div class="custom-map-pin" style="
            width: ${size}px; height: ${size}px; 
            background: ${color}; 
            border: 2px solid #fff; 
            border-radius: 50%; 
            display: flex; align-items: center; justify-content: center; 
            box-shadow: 0 0 10px rgba(0,0,0,0.5), 0 0 10px ${color};
            color: #fff; font-size: ${size * 0.45}px;
        "><i class="${iconClass}"></i></div>`;
    };
    
    // Render shelters (Auditoriums/Relief Camps)
    if (showShelters) {
        state.shelters.forEach(shelter => {
            const icon = L.divIcon({
                html: createMarkerHtml("fa-solid fa-person-shelter", "var(--color-success)"),
                className: "leaflet-custom-div-icon",
                iconSize: [30, 30]
            });
            
            L.marker(shelter.coords, { icon })
                .bindPopup(`<strong>${shelter.name}</strong><br>Capacity: ${shelter.capacity}<br><span style="font-size:0.75rem">${shelter.desc}</span>`)
                .addTo(markerGroup);
        });
    }
    
    // Render hospitals
    state.hospitals.forEach(hosp => {
        const icon = L.divIcon({
            html: createMarkerHtml("fa-solid fa-square-h", "var(--color-info)"),
            className: "leaflet-custom-div-icon",
            iconSize: [30, 30]
        });
        L.marker(hosp.coords, { icon })
            .bindPopup(`<strong>${hosp.name}</strong><br>Load: ${hosp.capacity}`)
            .addTo(markerGroup);
    });
    
    // Render active victims / SOS alerts
    if (showVictims) {
        state.victims.forEach(v => {
            if (v.status === 'Resolved') return;
            
            // Pulsating pin based on severity
            const color = v.severity === 'High' ? 'var(--color-danger)' : 'var(--color-warning)';
            const iconClass = v.name.includes('Inspection') ? 'fa-solid fa-magnifying-glass-location' : 'fa-solid fa-person-falling';
            
            const icon = L.divIcon({
                html: `<div class="pulse-marker-ring" style="
                    position: absolute; width: 44px; height: 44px; margin-top: -7px; margin-left: -7px;
                    border: 2px solid ${color}; border-radius: 50%; opacity: 0;
                    animation: ringPulse 1.5s infinite;
                "></div>` + createMarkerHtml(iconClass, color),
                className: "leaflet-custom-div-icon",
                iconSize: [30, 30]
            });
            
            L.marker(v.coords, { icon })
                .bindPopup(`<strong>${v.name}</strong><br>Severity: ${v.severity}<br>Urgency: ${v.medical}<br>Priority Score: ${v.score}`)
                .addTo(markerGroup);
        });
    }
    
    // Render search and rescue teams
    if (showTeams) {
        state.teams.forEach(team => {
            const icon = L.divIcon({
                html: createMarkerHtml("fa-solid fa-truck-medical", "var(--color-primary)"),
                className: "leaflet-custom-div-icon",
                iconSize: [30, 30]
            });
            
            L.marker(team.coords, { icon })
                .bindPopup(`<strong>${team.name}</strong><br>Status: ${team.status}`)
                .addTo(markerGroup);
        });
    }
}

function toggleMapLayer(layerType) {
    renderMap();
}

// --- Global DOM Render Coordinator ---
function renderAll() {
    saveToLocalStorage();
    
    // Render view specific components
    if (state.view === 'citizen') {
        renderCitizenPortal();
    } else {
        renderAdminPortal();
    }
    
    if (map) {
        renderMap();
    }
}

function renderCitizenPortal() {
    // 1. Volunteer Form view
    const volReg = document.getElementById("volunteer-registration");
    const volDash = document.getElementById("volunteer-dashboard");
    
    if (state.activeVolunteer) {
        volReg.classList.add("hidden");
        volDash.classList.remove("hidden");
        
        document.getElementById("active-vol-name").innerText = state.activeVolunteer.name;
        document.getElementById("active-vol-spec").innerText = state.activeVolunteer.skill;
        
        // Find tasks in victim queue assigned to me
        const volTaskList = document.getElementById("vol-task-list");
        const assignedVictims = state.victims.filter(v => v.assignedVol === state.activeVolunteer.name && v.status !== 'Resolved');
        
        if (assignedVictims.length > 0) {
            volTaskList.innerHTML = assignedVictims.map(v => `
                <div class="vol-task-card">
                    <h6>${v.name} <span class="badge badge-danger">High Alert</span></h6>
                    <p>${v.medical}</p>
                    <button class="btn btn-success btn-xs btn-block" onclick="completeVolunteerTask('${v.id}')">Mark Task Completed</button>
                </div>
            `).join('');
        } else {
            // Check if active volunteer completed task
            if (state.activeVolunteer.task.includes("Completed")) {
                volTaskList.innerHTML = `
                    <div class="vol-task-card" style="border-color: var(--color-success);">
                        <h6 class="text-success"><i class="fa-solid fa-circle-check"></i> Task Done</h6>
                        <p>Your previous delivery was successful. Standing by for more alerts.</p>
                    </div>
                `;
            } else {
                volTaskList.innerHTML = `<p class="no-tasks">No tasks assigned yet. Standing by for dispatch.</p>`;
            }
        }
    } else {
        volReg.classList.remove("hidden");
        volDash.classList.add("hidden");
        document.getElementById("volunteer-form").reset();
    }
}

function renderAdminPortal() {
    // 1. Refresh Counters
    const activeSOS = state.victims.filter(v => v.status !== 'Resolved').length;
    document.getElementById("stat-active-sos").innerText = activeSOS;
    document.getElementById("stat-active-vols").innerText = state.volunteers.length;
    
    // 2. Render Rescue table
    const tableBody = document.getElementById("rescue-queue-body");
    const activeIncidents = state.victims.filter(v => v.status !== 'Resolved');
    
    if (activeIncidents.length === 0) {
        tableBody.innerHTML = `
            <tr>
                <td colspan="5" style="text-align: center; color: var(--text-muted); padding: 2rem;">
                    <i class="fa-solid fa-square-check" style="font-size: 2rem; color: var(--color-success); margin-bottom: 0.5rem; display:block;"></i>
                    No active emergency incidents reported.
                </td>
            </tr>
        `;
    } else {
        // Sort by priority score descending
        activeIncidents.sort((a, b) => b.score - a.score);
        
        tableBody.innerHTML = activeIncidents.map(v => {
            const scoreClass = v.score >= 80 ? '' : (v.score >= 50 ? 'med' : 'low');
            let actionsHtml = "";
            
            if (v.status === 'Pending') {
                actionsHtml = `
                    <div class="vol-tracker-actions">
                        <button class="btn btn-danger btn-xs" onclick="dispatchRescueTeam('${v.id}')"><i class="fa-solid fa-truck-medical"></i> Dispatch Team</button>
                        <select class="btn btn-secondary btn-xs" onchange="assignVolunteerToVictim('${v.id}', this.value); this.selectedIndex=0;" style="width: 120px;">
                            <option value="">Assign Volunteer...</option>
                            ${state.volunteers
                                .filter(vol => vol.task.includes("Waiting") || vol.task.includes("Standby"))
                                .map(vol => `<option value="${vol.id}">${vol.name}</option>`).join('')}
                        </select>
                    </div>
                `;
            } else if (v.status === 'In Progress') {
                actionsHtml = `
                    <div class="vol-tracker-actions">
                        <span class="text-warning" style="font-size: 0.8rem; font-weight: 600;"><i class="fa-solid fa-spinner animate-spin"></i> In Progress (${v.assignedVol || 'Rescue Team'})</span>
                        <button class="btn btn-success btn-xs" onclick="resolveIncident('${v.id}')">Resolve</button>
                    </div>
                `;
            }
            
            return `
                <tr>
                    <td>
                        <strong>${v.name}</strong>
                        <div style="font-size: 0.75rem; color: var(--text-muted);">${v.coords[0].toFixed(5)}, ${v.coords[1].toFixed(5)}</div>
                    </td>
                    <td>
                        <div style="font-weight:600">${v.medical}</div>
                        <div style="font-size: 0.75rem; color: var(--text-muted);">Age: ${v.age || 'N/A'} | Reported: ${v.timestamp}</div>
                    </td>
                    <td>
                        <span class="priority-score-badge ${scoreClass}"><i class="fa-solid fa-bolt"></i> ${v.score}</span>
                    </td>
                    <td>
                        <span class="badge ${v.status === 'Pending' ? 'badge-danger' : 'badge-warning'}">${v.status}</span>
                    </td>
                    <td>
                        ${actionsHtml}
                    </td>
                </tr>
            `;
        }).join('');
    }
    
    // 3. Render Volunteer List on Dispatch Board
    const volListContainer = document.getElementById("admin-volunteer-list");
    volListContainer.innerHTML = state.volunteers.map(v => `
        <div class="vol-tracker-card">
            <div class="vol-tracker-info">
                <h4>${v.name} <span class="badge badge-success" style="font-size:0.6rem; padding:0.15rem 0.3rem">${v.status}</span></h4>
                <p>Specialty: <strong>${v.skill}</strong></p>
                <p style="color:var(--color-primary); font-weight:500; font-size:0.75rem; margin-top:0.15rem;">Task: ${v.task}</p>
            </div>
        </div>
    `).join('');
    
    // 4. Render inventory bars
    const inv = state.inventory;
    document.getElementById("inv-rations-val").innerText = `${inv.rations} / 1000 Packages`;
    document.getElementById("inv-rations-bar").style.width = `${(inv.rations/1000)*100}%`;
    document.getElementById("inv-rations-bar").className = `progress-fill ${(inv.rations < 300) ? 'bg-danger' : 'bg-success'}`;
    
    document.getElementById("inv-med-val").innerText = `${inv.medical} / 500 Kits`;
    document.getElementById("inv-med-bar").style.width = `${(inv.medical/500)*100}%`;
    document.getElementById("inv-med-bar").className = `progress-fill ${(inv.medical < 150) ? 'bg-danger' : 'bg-warning'}`;
    
    document.getElementById("inv-water-val").innerText = `${inv.water} / 1500 Liters`;
    document.getElementById("inv-water-bar").style.width = `${(inv.water/1500)*100}%`;
    document.getElementById("inv-water-bar").className = `progress-fill ${(inv.water < 450) ? 'bg-danger' : 'bg-success'}`;
    
    document.getElementById("inv-tents-val").innerText = `${inv.tents} / 400 Units`;
    document.getElementById("inv-tents-bar").style.width = `${(inv.tents/400)*100}%`;
    document.getElementById("inv-tents-bar").className = `progress-fill ${(inv.tents < 100) ? 'bg-danger' : 'bg-warning'}`;
}

// ==========================================
//    AUTHENTICATION CONTROL SYSTEM
// ==========================================

function checkAuthSession() {
    const authOverlay = document.getElementById("auth-overlay");
    const profileWidget = document.getElementById("user-profile-widget");
    const viewSwitch = document.getElementById("header-view-switch");
    
    if (state.currentUser) {
        // Logged in
        authOverlay.classList.add("hidden");
        profileWidget.classList.remove("hidden");
        profileWidget.className = `user-profile-widget role-${state.currentUser.role}`;
        
        document.getElementById("header-username").innerText = state.currentUser.name;
        document.getElementById("header-userrole").innerText = state.currentUser.role === 'admin' ? 'Emergency Responder' : 'Citizen';
        
        // Show view switch only for admins
        if (state.currentUser.role === 'admin') {
            viewSwitch.classList.remove("hidden");
        } else {
            viewSwitch.classList.add("hidden");
            // If they are on admin view but logged in as citizen, switch back
            if (state.view === 'admin') {
                switchView('citizen');
            }
        }
        
        renderAll();
        if (map) {
            setTimeout(() => { map.invalidateSize(); }, 300);
        }
    } else {
        // Not logged in
        authOverlay.classList.remove("hidden");
        profileWidget.classList.add("hidden");
        viewSwitch.classList.add("hidden");
    }
}

function switchAuthTab(tab) {
    const tabLogin = document.getElementById("tab-login");
    const tabRegister = document.getElementById("tab-register");
    const formLogin = document.getElementById("login-form");
    const formRegister = document.getElementById("register-form");
    
    if (tab === 'login') {
        tabLogin.classList.add("active");
        tabRegister.classList.remove("active");
        formLogin.classList.remove("hidden");
        formRegister.classList.add("hidden");
    } else {
        tabLogin.classList.remove("active");
        tabRegister.classList.add("active");
        formLogin.classList.add("hidden");
        formRegister.classList.remove("hidden");
    }
}

function toggleAdminKeyField(role) {
    const keyGroup = document.getElementById("admin-key-group");
    if (role === 'admin') {
        keyGroup.classList.remove("hidden");
    } else {
        keyGroup.classList.add("hidden");
    }
}

function handleLoginSubmit(e) {
    e.preventDefault();
    const email = document.getElementById("login-email").value.trim().toLowerCase();
    const password = document.getElementById("login-password").value;
    
    const users = JSON.parse(localStorage.getItem('resq_registered_users')) || [];
    const user = users.find(u => u.email === email && u.password === password);
    
    if (user) {
        state.currentUser = user;
        saveToLocalStorage();
        checkAuthSession();
        showSuccessNotification(`Signed in successfully as ${user.name}`);
        playBeepSound(500, 150);
    } else {
        alert("Invalid email or password. Please try again.");
    }
}

function handleRegisterSubmit(e) {
    e.preventDefault();
    const name = document.getElementById("reg-name").value.trim();
    const email = document.getElementById("reg-email").value.trim().toLowerCase();
    const password = document.getElementById("reg-password").value;
    const role = document.getElementById("reg-role").value;
    
    // Admin key simulation check
    if (role === 'admin') {
        const adminKey = document.getElementById("reg-admin-key").value;
        if (adminKey !== 'ADMIN123') {
            alert("Invalid Emergency Responder Security Key. Admin registration denied.");
            return;
        }
    }
    
    const users = JSON.parse(localStorage.getItem('resq_registered_users')) || [];
    if (users.find(u => u.email === email)) {
        alert("Email already registered. Please sign in instead.");
        return;
    }
    
    const newUser = { name, email, password, role };
    users.push(newUser);
    localStorage.setItem('resq_registered_users', JSON.stringify(users));
    
    state.currentUser = newUser;
    saveToLocalStorage();
    checkAuthSession();
    
    // Clear fields
    document.getElementById("register-form").reset();
    document.getElementById("admin-key-group").classList.add("hidden");
    
    showSuccessNotification(`Account registered! Welcome, ${name}`);
    playBeepSound(600, 200);
}

function useDemoLogin(role) {
    const emailField = document.getElementById("login-email");
    const passwordField = document.getElementById("login-password");
    
    if (role === 'citizen') {
        emailField.value = 'citizen@resq.org';
        passwordField.value = 'citizen123';
    } else {
        emailField.value = 'admin@resq.org';
        passwordField.value = 'admin123';
    }
    
    // Trigger submit directly
    const loginForm = document.getElementById("login-form");
    loginForm.requestSubmit();
}

function handleLogout() {
    if (confirm("Are you sure you want to sign out of the ResQ AI platform?")) {
        state.currentUser = null;
        // Also reset view state
        state.view = 'citizen';
        saveToLocalStorage();
        checkAuthSession();
        showSuccessNotification("Signed out successfully.");
        playBeepSound(400, 100);
    }
}
