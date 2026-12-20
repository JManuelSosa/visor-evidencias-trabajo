const OPTIMIZABLE_TYPES = ['image/jpeg', 'image/png'];
const MAX_CURRENT = 2;

let active = 0;
const waiting:Array<() => void> = [];
const MIN_OPTIMIZE_BYTES:number = 300 * 1024;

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
    return OPTIMIZABLE_TYPES.includes(file.type)
    && file.size >= MIN_OPTIMIZE_BYTES
    && typeof Worker !== 'undefined'
    && typeof OffscreenCanvas !== 'undefined';
}

type ImageOptions = {
    maxSide?:number;
    quality?:number;
};

async function createWorker(): Promise<Worker> {
    if (import.meta.env.DEV) {
        // En desarrollo Vite sirve desde otro origen (:5173) y el navegador bloquea Workers cross-origin.
        // El import dinámico se elimina en el build de producción.
        const { default: workerUrl } = await import('../core/workers/ImageWorker.ts?worker&url');
        const absolute = new URL(workerUrl, import.meta.url).href;
        const blob = new Blob([`import ${JSON.stringify(absolute)};`], { type: 'text/javascript' });
        return new Worker(URL.createObjectURL(blob), { type: 'module' });
    }

    return new Worker(new URL('../core/workers/ImageWorker.ts', import.meta.url), { type: 'module' });
}

export async function optimizeImage(file:File, signal:AbortSignal, options:ImageOptions = {}):Promise<File> {

    const { maxSide = 1600, quality = 75 } = options;
    await acquire(signal);
    let worker:Worker|undefined;

    try {

        worker = await createWorker();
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
