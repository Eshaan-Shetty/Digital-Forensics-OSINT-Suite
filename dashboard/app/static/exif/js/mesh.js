(() => {
    const canvas = document.getElementById('cyberCanvas');
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const prefersReducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    let width, height, particles = [];

    // Exact match to StegaCrypt particle network & hover split behavior
    const CONFIG = {
        particleCount: 160,
        particleSize: 4,
        particleColor: { r: 212, g: 225, b: 255 },  // #D4E1FF
        particleOpacity: 0.5,
        linkDistance: 200,
        linkColor: { r: 212, g: 225, b: 255 },      // #D4E1FF
        linkOpacity: 0.6,
        linkWidth: 2,
        moveSpeed: 3,
        mouseRepulseDistance: 100,
        mouseRepulseDuration: 0.4,
    };

    const mouse = { x: -9999, y: -9999 };

    function resize() {
        width = window.innerWidth;
        height = window.innerHeight;
        canvas.width = width;
        canvas.height = height;
        initParticles();
    }

    class Particle {
        constructor() {
            this.x = Math.random() * width;
            this.y = Math.random() * height;
            const angle = Math.random() * Math.PI * 2;
            this.vx = Math.cos(angle) * (Math.random() * 0.5 + 0.1) * CONFIG.moveSpeed;
            this.vy = Math.sin(angle) * (Math.random() * 0.5 + 0.1) * CONFIG.moveSpeed;

            this.baseVx = this.vx;
            this.baseVy = this.vy;
        }

        update() {
            const dx = this.x - mouse.x;
            const dy = this.y - mouse.y;
            const distSq = dx * dx + dy * dy;
            const repulseRadiusSq = CONFIG.mouseRepulseDistance * CONFIG.mouseRepulseDistance;

            if (distSq < repulseRadiusSq && distSq > 0) {
                const dist = Math.sqrt(distSq);
                const force = (CONFIG.mouseRepulseDistance - dist) / CONFIG.mouseRepulseDistance;
                const nx = dx / dist;
                const ny = dy / dist;

                this.vx += nx * force * 5;
                this.vy += ny * force * 5;
            } else {
                this.vx += (this.baseVx - this.vx) * 0.05;
                this.vy += (this.baseVy - this.vy) * 0.05;
            }

            this.x += this.vx;
            this.y += this.vy;

            if (this.x < 0) { this.x = 0; this.vx *= -1; this.baseVx *= -1; }
            if (this.x > width) { this.x = width; this.vx *= -1; this.baseVx *= -1; }
            if (this.y < 0) { this.y = 0; this.vy *= -1; this.baseVy *= -1; }
            if (this.y > height) { this.y = height; this.vy *= -1; this.baseVy *= -1; }
        }

        draw() {
            ctx.beginPath();
            ctx.arc(this.x, this.y, CONFIG.particleSize, 0, Math.PI * 2);
            ctx.fillStyle = `rgba(${CONFIG.particleColor.r}, ${CONFIG.particleColor.g}, ${CONFIG.particleColor.b}, ${CONFIG.particleOpacity})`;
            ctx.fill();
        }
    }

    function initParticles() {
        particles = [];
        const area = width * height;
        const baseArea = 1920 * 1080;
        const scaledCount = Math.max(50, Math.floor(CONFIG.particleCount * (area / baseArea)));

        for (let i = 0; i < scaledCount; i++) {
            particles.push(new Particle());
        }
    }

    function drawLines() {
        for (let i = 0; i < particles.length; i++) {
            for (let j = i + 1; j < particles.length; j++) {
                const dx = particles[i].x - particles[j].x;
                const dy = particles[i].y - particles[j].y;
                const distSq = dx * dx + dy * dy;
                const maxDistSq = CONFIG.linkDistance * CONFIG.linkDistance;

                if (distSq < maxDistSq) {
                    const opacity = (1 - Math.sqrt(distSq) / CONFIG.linkDistance) * CONFIG.linkOpacity;
                    ctx.beginPath();
                    ctx.moveTo(particles[i].x, particles[i].y);
                    ctx.lineTo(particles[j].x, particles[j].y);
                    ctx.strokeStyle = `rgba(${CONFIG.linkColor.r}, ${CONFIG.linkColor.g}, ${CONFIG.linkColor.b}, ${opacity})`;
                    ctx.lineWidth = CONFIG.linkWidth;
                    ctx.stroke();
                }
            }
        }
    }

    function animate() {
        ctx.clearRect(0, 0, width, height);
        if (!prefersReducedMotion) particles.forEach(p => p.update());
        drawLines();
        particles.forEach(p => p.draw());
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
