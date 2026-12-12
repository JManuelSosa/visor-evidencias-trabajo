import { encode } from '@jsquash/webp';
import resize from '@jsquash/resize';

interface Request {
    file:File;
    maxSide:number;
    quality:number;
}

const workerCtx = self as unknown as {
    postMessage(message:unknown, transfer?:Transferable[]):void;
}

self.onmessage = async({ data }: MessageEvent<Request>) => {

    try {
        const bitmap = await createImageBitmap(data.file);
        const { width, height } = bitmap;

        const canvas = new OffscreenCanvas(width, height);
        canvas.getContext('2d')!.drawImage(bitmap, 0, 0);
        bitmap.close();

        let img = canvas.getContext('2d')!.getImageData(0, 0, width, height);
        canvas.width = canvas.height = 0;

        const scale = Math.min(1, data.maxSide / Math.max(width, height));

        if(scale < 1) {
            img = await resize(img, {
                width: Math.round(width * scale),
                height: Math.round(height * scale)
            });
        }

        const buffer = await encode(img, { quality: data.quality });
        workerCtx.postMessage({ buffer }, [buffer]);
    }
    catch(e) {
        workerCtx.postMessage({ error: String(e) });
    }
}
