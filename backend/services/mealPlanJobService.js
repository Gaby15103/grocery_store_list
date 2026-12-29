const crypto = require('node:crypto');
const hermesMealPlanService = require('./hermesMealPlanService');

const jobs = new Map();
let queueTail = Promise.resolve();

function enqueueHermes(fn) {
    const run = queueTail.then(fn, fn);
    queueTail = run.catch(() => {});
    return run;
}

function startMealPlanJob({ io, groupId, payload, onComplete }) {
    const jobId = crypto.randomUUID();
    const startedAt = Date.now();

    const job = {
        jobId,
        groupId,
        status: 'queued',
        stage: 'queued',
        startedAt,
        updatedAt: startedAt,
        error: null,
        result: null,
    };
    jobs.set(jobId, job);

    const room = String(groupId);
    const emitStatus = () => {
        job.updatedAt = Date.now();
        if (!io) return;
        io.to(room).emit('mealPlan:status', {
            jobId,
            groupId,
            status: job.status,
            stage: job.stage,
            elapsedMs: Date.now() - startedAt,
        });
    };

    emitStatus();

    const heartbeat = setInterval(() => {
        if (job.status === 'queued' || job.status === 'running') {
            emitStatus();
        }
    }, 12000);

    enqueueHermes(async () => {
        job.status = 'running';
        job.stage = 'hermes_oneshot';
        emitStatus();

        const recipes = await hermesMealPlanService.generateWeeklyRecipes(payload);
        const saved = await onComplete(recipes);

        job.status = 'completed';
        job.stage = 'done';
        job.result = saved;
        clearInterval(heartbeat);

        io.to(room).emit('mealPlan:completed', {
            jobId,
            groupId,
            plan: saved,
            elapsedMs: Date.now() - startedAt,
        });
    }).catch((err) => {
        job.status = 'failed';
        job.stage = 'error';
        job.error = err?.message || 'Hermes generation failed';
        clearInterval(heartbeat);

        io.to(room).emit('mealPlan:failed', {
            jobId,
            groupId,
            error: job.error,
            elapsedMs: Date.now() - startedAt,
        });
    });

    return job;
}

function getMealPlanJob(jobId) {
    return jobs.get(jobId) || null;
}

module.exports = { startMealPlanJob, getMealPlanJob };