'use strict';

// Synchronous reads for the seating adapters, with ordered native Firefox writes.
async function SeatKeeperStorage(storage, onError) {
    let cache = Object.create(null);
    let loading = true;
    const duringLoad = [];
    const pending = new Map();
    let queue = Promise.resolve();
    function apply(changes) {
        for (const [key, change] of Object.entries(changes)) {
            if (pending.has(key)) continue;
            if (Object.hasOwn(change, 'newValue')) cache[key] = change.newValue;
            else delete cache[key];
        }
    }
    storage.onChanged.addListener((changes, area) => {
        if (area !== 'local') return;
        if (loading) duringLoad.push(changes);
        else apply(changes);
    });
    cache = Object.assign(Object.create(null), await storage.local.get(null));
    loading = false;
    duringLoad.forEach(apply);

    function write(key, value, remove) {
        pending.set(key, (pending.get(key) || 0) + 1);
        if (remove) delete cache[key];
        else cache[key] = structuredClone(value);
        queue = queue.then(async () => {
            let failure;
            try {
                if (remove) await storage.local.remove(key);
                else await storage.local.set({ [key]: value });
            } catch (error) { failure = error; }
            finally {
                const count = pending.get(key) - 1;
                if (count) pending.set(key, count);
                else {
                    pending.delete(key);
                    try {
                        const current = await storage.local.get(key);
                        // A newer user action can arrive while the read is pending.
                        if (!pending.has(key)) {
                            if (Object.hasOwn(current, key)) cache[key] = current[key];
                            else delete cache[key];
                        }
                    } catch (error) { failure ||= error; }
                }
            }
            if (failure) onError(failure);
        }).catch(onError);
    }
    return {
        get: (key, fallback) => Object.hasOwn(cache, key) ? structuredClone(cache[key]) : fallback,
        set: (key, value) => write(key, structuredClone(value), false),
        remove: key => write(key, undefined, true),
        flush: () => queue
    };
}
