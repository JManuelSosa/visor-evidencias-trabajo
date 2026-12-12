const OPTIMIZABLE_TYPES = ['image/jpeg', 'image/png'];
const MAX_CURRENT = 2;

let active = 0;
const waiting: Array<() => void> = [];

function acquire(signal:AbortSignal): Promise<void> {

    if(signal.aborted) return Promise.reject(new Error('UPLOAD_CANCELED'));

    if(active < MAX_CURRENT) {
        active++;
        return Promise.resolve();
    }

    return new Promise((resolve, reject) => {

        const grant = () => {
            signal.removeEventListener('abort', onAbort);
            active++;
            resolve();
        }

        const onAbort = () => {

            const i = waiting.indexOf(grant);

            if(i !== -1) waiting.splice(i, 1);
            reject(new Error('UPLOAD_CANCELED'));
        }

        waiting.push(grant);
        signal.addEventListener('abort', onAbort, { once:true });
    });

}

function release():void {
    active--;
    waiting.shift()?.();
}

function runWorker(worker:Worker, file:File, maxSide:number, quality:number, signal:AbortSignal):Promise<ArrayBuffer> {

    return new Promise((resolve, reject) => {

        if(signal.aborted) return reject(new Error('UPLOAD_CANCELED'));

        const onAbort = () => reject(new Error('UPLOAD_CANCELED'));
        signal.addEventListener('abort', onAbort, { once:true });

        const done = () => signal.removeEventListener('abort', onAbort);

        worker.onmessage = (e:MessageEvent) => {
            done();
            e.data.error ? reject(new Error('IMAGE_OPTIMIZE_FAILED')) : resolve(e.data.buffer);
        }

        worker.onerror = () => { done(); reject(new Error('IMAGE_OPTIMIZE_FAILED')) };
        worker.postMessage({ file, maxSide, quality });
    });


}

export function canOptimize(file:File):boolean {
    return OPTIMIZABLE_TYPES.includes(file.type) && typeof Worker !== 'undefined' && typeof OffscreenCanvas !== 'undefined';
}

type ImageOptions = {
    maxSide?:number;
    quality?:number;
};

export async function optimizeImage(file:File, signal:AbortSignal, options:ImageOptions = {}):Promise<File> {

    const { maxSide = 1600, quality = 75 } = options;
    await acquire(signal);
    let worker:Worker|undefined;

    try {

        worker = new Worker(new URL('../core/workers/ImageWorker.ts', import.meta.url), { type: 'module' });
        const buffer = await runWorker(worker, file, maxSide, quality, signal);

        if(buffer.byteLength >= file.size) return file;

        const baseName = file.name.replace(/\.[^.]+$/, '');

        return new File([buffer], `${baseName}.webp`, { type: 'image/webp', lastModified:Date.now() });
    }
    finally {
        worker?.terminate();
        release();
    }

}
