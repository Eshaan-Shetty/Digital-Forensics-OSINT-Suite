(() => {
    const canvas = document.getElementById('cyberCanvas');
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const prefersReducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    let width = 0;
    let height = 0;
    let particles = [];

    const CONFIG = {
        particleCount: 160,
        particleSize: 4,
        particleColor: { r: 212, g: 225, b: 255 },
        particleOpacity: 0.5,
        linkDistance: 200,
        linkColor: { r: 212, g: 225, b: 255 },
        linkOpacity: 0.6,
        linkWidth: 2,
        moveSpeed: 3,
        mouseRepulseDistance: 100,
        mouseRepulseDuration: 0.4,
        densityArea: 300
    };

    const mouse = { x: -9999, y: -9999 };

    function createParticle() {
        const angle = Math.random() * Math.PI * 2;
        const speed = CONFIG.moveSpeed * (0.5 + Math.random() * 0.5);
        return {
            x: Math.random() * width,
            y: Math.random() * height,
            vx: Math.cos(angle) * speed,
            vy: Math.sin(angle) * speed,
            size: CONFIG.particleSize,
            opacity: CONFIG.particleOpacity
        };
    }

    function adjustParticleCount() {
        const area = width * height;
        const targetCount = Math.floor((area / (CONFIG.densityArea * CONFIG.densityArea)) * CONFIG.particleCount);
        const count = Math.min(Math.max(targetCount, 40), 260);
        while (particles.length < count) particles.push(createParticle());
        while (particles.length > count) particles.pop();
    }

    function resize() {
        width = canvas.width = window.innerWidth;
        height = canvas.height = window.innerHeight;
        adjustParticleCount();
    }

    function updateParticles() {
        for (let i = 0; i < particles.length; i++) {
            const p = particles[i];

            if (mouse.x !== -9999) {
                const dx = p.x - mouse.x;
                const dy = p.y - mouse.y;
                const dist = Math.hypot(dx, dy);
                if (dist < CONFIG.mouseRepulseDistance && dist > 0) {
                    const force = (CONFIG.mouseRepulseDistance - dist) / CONFIG.mouseRepulseDistance;
                    const angle = Math.atan2(dy, dx);
                    p.vx += Math.cos(angle) * force * 6;
                    p.vy += Math.sin(angle) * force * 6;
                }
            }

            const currentSpeed = Math.hypot(p.vx, p.vy);
            const maxSpeed = CONFIG.moveSpeed * 3;
            if (currentSpeed > maxSpeed) {
                p.vx = (p.vx / currentSpeed) * maxSpeed;
                p.vy = (p.vy / currentSpeed) * maxSpeed;
            }

            if (currentSpeed > CONFIG.moveSpeed) {
                const decay = 1 - CONFIG.mouseRepulseDuration * 0.02;
                p.vx *= decay;
                p.vy *= decay;
            }

            p.x += p.vx * 0.15;
            p.y += p.vy * 0.15;

            if (p.x < 0) { p.x = 0; p.vx = Math.abs(p.vx); }
            else if (p.x > width) { p.x = width; p.vx = -Math.abs(p.vx); }

            if (p.y < 0) { p.y = 0; p.vy = Math.abs(p.vy); }
            else if (p.y > height) { p.y = height; p.vy = -Math.abs(p.vy); }
        }
    }

    function drawParticles() {
        const { r, g, b } = CONFIG.particleColor;
        const { r: lr, g: lg, b: lb } = CONFIG.linkColor;

        ctx.lineWidth = CONFIG.linkWidth;
        for (let i = 0; i < particles.length; i++) {
            const a = particles[i];
            for (let j = i + 1; j < particles.length; j++) {
                const bP = particles[j];
                const dx = a.x - bP.x;
                const dy = a.y - bP.y;
                if (Math.abs(dx) > CONFIG.linkDistance || Math.abs(dy) > CONFIG.linkDistance) continue;
                const dist = Math.hypot(dx, dy);
                if (dist < CONFIG.linkDistance) {
                    const opacity = (1 - dist / CONFIG.linkDistance) * CONFIG.linkOpacity;
                    ctx.beginPath();
                    ctx.moveTo(a.x, a.y);
                    ctx.lineTo(bP.x, bP.y);
                    ctx.strokeStyle = `rgba(${lr}, ${lg}, ${lb}, ${opacity})`;
                    ctx.stroke();
                }
            }
        }

        for (let i = 0; i < particles.length; i++) {
            const p = particles[i];
            ctx.beginPath();
            ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
            ctx.fillStyle = `rgba(${r}, ${g}, ${b}, ${p.opacity})`;
            ctx.fill();
        }
    }

    function animate() {
        ctx.clearRect(0, 0, width, height);
        if (!prefersReducedMotion) updateParticles();
        drawParticles();
        if (!prefersReducedMotion) requestAnimationFrame(animate);
    }

    window.addEventListener('mousemove', e => {
        mouse.x = e.clientX;
        mouse.y = e.clientY;
    });

    window.addEventListener('mouseleave', () => {
        mouse.x = -9999;
        mouse.y = -9999;
    });

    window.addEventListener('resize', resize);

    resize();
    animate();
})();
