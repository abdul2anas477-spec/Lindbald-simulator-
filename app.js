/**
 * Quantum Dynamics | Lindblad Master Equation Simulator
 * Architecture:
 * 1. State Management (Parameters & Current Bloch Vector)
 * 2. Math/Physics Core (RK4 Integrator for Lindblad eq)
 * 3. 3D Renderer (Three.js Bloch Sphere)
 * 4. 2D Renderer (Chart.js Population Dynamics)
 * 5. UI/Event Listeners
 */

// --- 1. STATE & PARAMS ---
const params = {
    wx: 1.0,    // Rabi frequency X
    wy: 0.0,    // Rabi frequency Y
    delta: 0.0, // Detuning
    gamma: 0.1, // Spontaneous emission rate
    gammaup: 0.0, // Thermal excitation rate
    gammax: 0.0, // X-Dephasing rate
    gammay: 0.0, // Y-Dephasing rate
    gammaz: 0.05, // Z-Dephasing rate
    dt: 0.02     // Simulation time step
};

let state = { x: 0, y: 0, z: 1 }; // Initial state |e>
let isPlaying = false;
let animationId = null;
let time = 0;

// Trail history for 3D visualization
const MAX_TRAIL_LENGTH = 500;
let stateHistory = [];

// Data history for Chart
const MAX_CHART_POINTS = 300;
let chartTime = [];
let chartPe = []; // Population of excited state (vz=1)
let chartPg = []; // Population of ground state (vz=-1)

// --- 2. PHYSICS ENGINE (Lindblad via Bloch equations) ---
function getDerivatives(v) {
    const { wx, wy, delta, gamma, gammaup, gammax, gammay, gammaz } = params;
    
    // Total decay rates for each component from generalized Lindbladians
    const decayX = (gamma + gammaup) / 2 + gammay + gammaz;
    const decayY = (gamma + gammaup) / 2 + gammax + gammaz;
    const decayZ = gamma + gammaup + gammax + gammay;
    
    return {
        x: -delta * v.y + wy * v.z - decayX * v.x,
        y: delta * v.x - wx * v.z - decayY * v.y,
        z: -wy * v.x + wx * v.y - decayZ * v.z - (gamma - gammaup)
    };
}

function rk4Step() {
    const dt = params.dt;
    const k1 = getDerivatives(state);
    
    const v2 = { x: state.x + k1.x*dt/2, y: state.y + k1.y*dt/2, z: state.z + k1.z*dt/2 };
    const k2 = getDerivatives(v2);
    
    const v3 = { x: state.x + k2.x*dt/2, y: state.y + k2.y*dt/2, z: state.z + k2.z*dt/2 };
    const k3 = getDerivatives(v3);
    
    const v4 = { x: state.x + k3.x*dt, y: state.y + k3.y*dt, z: state.z + k3.z*dt };
    const k4 = getDerivatives(v4);
    
    state.x += (k1.x + 2*k2.x + 2*k3.x + k4.x) * (dt/6);
    state.y += (k1.y + 2*k2.y + 2*k3.y + k4.y) * (dt/6);
    state.z += (k1.z + 2*k2.z + 2*k3.z + k4.z) * (dt/6);
    
    time += dt;
}

// --- 3. 3D RENDERER (THREE.JS) ---
const container = document.getElementById('canvas-container');
const scene = new THREE.Scene();

// Camera setup
const camera = new THREE.PerspectiveCamera(45, container.clientWidth / container.clientHeight, 0.1, 100);
camera.position.set(2.5, 2.0, 3.0);

// Renderer setup
const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
renderer.setSize(container.clientWidth, container.clientHeight);
renderer.setPixelRatio(window.devicePixelRatio);
container.appendChild(renderer.domElement);

// Controls
const controls = new THREE.OrbitControls(camera, renderer.domElement);
controls.enableDamping = true;
controls.dampingFactor = 0.05;

// Aesthetics: Bloch Sphere Components
// 1. Transparent Surface
const sphereGeo = new THREE.SphereGeometry(1, 64, 64);
const sphereMat = new THREE.MeshPhysicalMaterial({
    color: 0x111133,
    transparent: true,
    opacity: 0.15,
    roughness: 0.1,
    transmission: 0.9,
    thickness: 0.5
});
const sphere = new THREE.Mesh(sphereGeo, sphereMat);
scene.add(sphere);

// 2. Wireframe / Grid
const wireMat = new THREE.MeshBasicMaterial({ color: 0x4444aa, wireframe: true, transparent: true, opacity: 0.2 });
const wireSphere = new THREE.Mesh(sphereGeo, wireMat);
scene.add(wireSphere);

// Equator
const equatorGeo = new THREE.RingGeometry(0.99, 1.01, 64);
const equatorMat = new THREE.MeshBasicMaterial({ color: 0x4444aa, side: THREE.DoubleSide, transparent: true, opacity: 0.5 });
const equator = new THREE.Mesh(equatorGeo, equatorMat);
equator.rotation.x = Math.PI / 2;
scene.add(equator);

// Axes
const axesGroup = new THREE.Group();
const lineMat = new THREE.LineBasicMaterial({ color: 0x666666, transparent: true, opacity: 0.5 });

function createAxis(p1, p2) {
    const geo = new THREE.BufferGeometry().setFromPoints([p1, p2]);
    return new THREE.Line(geo, lineMat);
}
axesGroup.add(createAxis(new THREE.Vector3(-1.2, 0, 0), new THREE.Vector3(1.2, 0, 0))); // X
axesGroup.add(createAxis(new THREE.Vector3(0, -1.2, 0), new THREE.Vector3(0, 1.2, 0))); // Y
axesGroup.add(createAxis(new THREE.Vector3(0, 0, -1.2), new THREE.Vector3(0, 0, 1.2))); // Z
scene.add(axesGroup);

// Labels for Axes
// Quick pure-canvas text textures for labels
function createLabel(text, position, colorStr = "rgba(255,255,255,0.7)") {
    const canvas = document.createElement('canvas');
    canvas.width = 64; canvas.height = 64;
    const ctx = canvas.getContext('2d');
    ctx.font = '24px Outfit';
    ctx.fillStyle = colorStr;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, 32, 32);
    
    const texture = new THREE.CanvasTexture(canvas);
    const spriteMat = new THREE.SpriteMaterial({ map: texture });
    const sprite = new THREE.Sprite(spriteMat);
    sprite.position.copy(position);
    sprite.scale.set(0.4, 0.4, 0.4);
    return sprite;
}

scene.add(createLabel("X", new THREE.Vector3(1.3, 0, 0)));
scene.add(createLabel("Y", new THREE.Vector3(0, 1.3, 0)));
scene.add(createLabel("|e>", new THREE.Vector3(0, 0, 1.3), "#f472b6"));
scene.add(createLabel("|g>", new THREE.Vector3(0, 0, -1.3), "#2dd4bf"));


// State Vector Arrow
// Note: Three.js Y is UP. In our physics model, Z is usually up/down (|e>, |g>).
// We map: Physics (x, y, z) -> Three.js (x, z, y) so physics Z points UP in 3D.
const arrowColor = 0x38bdf8;
const stateVector = new THREE.ArrowHelper(
    new THREE.Vector3(state.x, state.z, state.y).normalize(),
    new THREE.Vector3(0, 0, 0),
    1, // Length
    arrowColor,
    0.2, // Head length
    0.1  // Head width
);
scene.add(stateVector);

// Trail
const trailGeo = new THREE.BufferGeometry();
const trailMat = new THREE.LineBasicMaterial({ 
    color: 0x38bdf8, 
    transparent: true, 
    opacity: 0.6,
    linewidth: 2 
});
const trailLine = new THREE.Line(trailGeo, trailMat);
scene.add(trailLine);

// Lighting
const ambientLight = new THREE.AmbientLight(0xffffff, 0.5);
scene.add(ambientLight);
const pointLight = new THREE.PointLight(0xffffff, 1);
pointLight.position.set(5, 5, 5);
scene.add(pointLight);

// Handle Resize
window.addEventListener('resize', () => {
    camera.aspect = container.clientWidth / container.clientHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(container.clientWidth, container.clientHeight);
});

// --- 4. 2D RENDERER (CHART.JS) ---
const chartCtx = document.getElementById('population-chart').getContext('2d');
Chart.defaults.color = '#94a3b8';
Chart.defaults.font.family = 'Inter';

const popChart = new Chart(chartCtx, {
    type: 'line',
    data: {
        labels: chartTime,
        datasets: [
            {
                label: 'Excited State |e>',
                data: chartPe,
                borderColor: '#f472b6',
                backgroundColor: 'rgba(244, 114, 182, 0.1)',
                borderWidth: 2,
                pointRadius: 0,
                fill: true,
                tension: 0.4
            },
            {
                label: 'Ground State |g>',
                data: chartPg,
                borderColor: '#2dd4bf',
                backgroundColor: 'rgba(45, 212, 191, 0.1)',
                borderWidth: 2,
                pointRadius: 0,
                fill: true,
                tension: 0.4
            }
        ]
    },
    options: {
        responsive: true,
        maintainAspectRatio: false,
        animation: false,
        scales: {
            x: {
                title: { display: true, text: 'Time' },
                ticks: { display: false } // Hide x-axis labels for smooth streaming
            },
            y: {
                min: 0,
                max: 1,
                title: { display: true, text: 'Population' }
            }
        },
        plugins: {
            legend: {
                position: 'top',
                labels: { usePointStyle: true }
            }
        }
    }
});

// --- 5. UI & EVENT LOOP ---
const inputs = {
    vx: document.getElementById('init-vx'),
    vy: document.getElementById('init-vy'),
    vz: document.getElementById('init-vz'),
    wx: document.getElementById('param-wx'),
    wy: document.getElementById('param-wy'),
    delta: document.getElementById('param-delta'),
    gamma: document.getElementById('param-gamma'),
    gammaup: document.getElementById('param-gammaup'),
    gammax: document.getElementById('param-gammax'),
    gammay: document.getElementById('param-gammay'),
    gammaz: document.getElementById('param-gammaz'),
    dt: document.getElementById('param-dt')
};

const displays = {
    vx: document.getElementById('val-vx'),
    vy: document.getElementById('val-vy'),
    vz: document.getElementById('val-vz'),
    wx: document.getElementById('val-wx'),
    wy: document.getElementById('val-wy'),
    delta: document.getElementById('val-delta'),
    gamma: document.getElementById('val-gamma'),
    gammaup: document.getElementById('val-gammaup'),
    gammax: document.getElementById('val-gammax'),
    gammay: document.getElementById('val-gammay'),
    gammaz: document.getElementById('val-gammaz'),
    dt: document.getElementById('val-dt')
};

const btnPlay = document.getElementById('btn-play');
const btnReset = document.getElementById('btn-reset');
const btnNormalize = document.getElementById('btn-normalize');

// Sync inputs -> state
function syncParams() {
    params.wx = parseFloat(inputs.wx.value);
    params.wy = parseFloat(inputs.wy.value);
    params.delta = parseFloat(inputs.delta.value);
    params.gamma = parseFloat(inputs.gamma.value);
    params.gammaup = parseFloat(inputs.gammaup.value);
    params.gammax = parseFloat(inputs.gammax.value);
    params.gammay = parseFloat(inputs.gammay.value);
    params.gammaz = parseFloat(inputs.gammaz.value);
    params.dt = parseFloat(inputs.dt.value);
    
    displays.wx.innerText = params.wx.toFixed(2);
    displays.wy.innerText = params.wy.toFixed(2);
    displays.delta.innerText = params.delta.toFixed(2);
    displays.gamma.innerText = params.gamma.toFixed(2);
    displays.gammaup.innerText = params.gammaup.toFixed(2);
    displays.gammax.innerText = params.gammax.toFixed(2);
    displays.gammay.innerText = params.gammay.toFixed(2);
    displays.gammaz.innerText = params.gammaz.toFixed(2);
    displays.dt.innerText = params.dt.toFixed(3);
}

function syncStateFromInputs() {
    if(isPlaying) return; // Don't allow manual state changes while playing
    state.x = parseFloat(inputs.vx.value);
    state.y = parseFloat(inputs.vy.value);
    state.z = parseFloat(inputs.vz.value);
    
    displays.vx.innerText = state.x.toFixed(2);
    displays.vy.innerText = state.y.toFixed(2);
    displays.vz.innerText = state.z.toFixed(2);
    
    updateVisuals();
}

function updateInputsFromState() {
    inputs.vx.value = state.x;
    inputs.vy.value = state.y;
    inputs.vz.value = state.z;
    
    displays.vx.innerText = state.x.toFixed(2);
    displays.vy.innerText = state.y.toFixed(2);
    displays.vz.innerText = state.z.toFixed(2);
}

// Listeners
Object.keys(params).forEach(k => {
    inputs[k].addEventListener('input', syncParams);
});
['vx', 'vy', 'vz'].forEach(k => {
    inputs[k].addEventListener('input', syncStateFromInputs);
});

btnNormalize.addEventListener('click', () => {
    const norm = Math.sqrt(state.x**2 + state.y**2 + state.z**2);
    if(norm > 0) {
        state.x /= norm;
        state.y /= norm;
        state.z /= norm;
        updateInputsFromState();
        updateVisuals();
    }
});

function resetSimulation() {
    isPlaying = false;
    btnPlay.innerText = "Play";
    time = 0;
    stateHistory = [];
    chartTime.length = 0;
    chartPe.length = 0;
    chartPg.length = 0;
    
    // Read current UI sliders for initial state
    state.x = parseFloat(inputs.vx.value);
    state.y = parseFloat(inputs.vy.value);
    state.z = parseFloat(inputs.vz.value);
    
    updateVisuals();
    popChart.update();
}

btnReset.addEventListener('click', resetSimulation);

btnPlay.addEventListener('click', () => {
    isPlaying = !isPlaying;
    btnPlay.innerText = isPlaying ? "Pause" : "Play";
});

// Update visual representations based on current `state`
function updateVisuals() {
    // 1. Update 3D Arrow
    // Mapping: physics(x,y,z) -> three(x, z, y) to make Z up
    const dir = new THREE.Vector3(state.x, state.z, state.y);
    const length = dir.length();
    
    if(length > 0.001) {
        stateVector.setDirection(dir.clone().normalize());
        stateVector.setLength(length, 0.2, 0.1);
    } else {
        // If length is 0, hide arrow
        stateVector.setLength(0.001, 0, 0);
    }
    
    // 2. Update Trail
    if(stateHistory.length > 0) {
        const pts = stateHistory.map(s => new THREE.Vector3(s.x, s.z, s.y));
        pts.push(new THREE.Vector3(state.x, state.z, state.y)); // current
        trailGeo.setFromPoints(pts);
    } else {
        trailGeo.setFromPoints([new THREE.Vector3(state.x, state.z, state.y)]);
    }
}

// Main Loop
function animate() {
    requestAnimationFrame(animate);
    
    if (isPlaying) {
        // Physics updates per frame (could do multiple steps for speed/accuracy)
        const stepsPerFrame = 2;
        for(let i=0; i<stepsPerFrame; i++) {
            rk4Step();
            
            // Record history
            stateHistory.push({ x: state.x, y: state.y, z: state.z });
            if(stateHistory.length > MAX_TRAIL_LENGTH) {
                stateHistory.shift();
            }
            
            // Update Chart Data
            // Population: Pe = (1 + vz)/2, Pg = (1 - vz)/2
            const pe = (1 + state.z) / 2;
            const pg = (1 - state.z) / 2;
            
            chartTime.push(time.toFixed(2));
            chartPe.push(pe);
            chartPg.push(pg);
            
            if(chartTime.length > MAX_CHART_POINTS) {
                chartTime.shift();
                chartPe.shift();
                chartPg.shift();
            }
        }
        
        updateInputsFromState(); // Update sliders to match simulation
        updateVisuals();
        popChart.update();
    }
    
    controls.update();
    renderer.render(scene, camera);
}

// Initialization
syncParams();
updateInputsFromState();
updateVisuals();
animate();
