import Image from "next/image";
import QRCode from "qrcode";

export async function QrLabel({ title, payload, detail, eager = false }: { title: string; payload: string; detail?: string; eager?: boolean }) {
  const image = await QRCode.toDataURL(payload, { width: 320, margin: 4 });
  return (
    <figure className="hopper-qr-label w-fit rounded-lg border bg-white p-4 text-center text-black print:break-inside-avoid">
      <Image src={image} alt={`QR code for ${title}`} width={200} height={200} loading={eager ? "eager" : undefined} unoptimized />
      <figcaption className="max-w-56 break-words">
        <strong className="block">{title}</strong>
        {detail && <span className="block text-sm">{detail}</span>}
        {!detail && <span className="text-xs">{payload}</span>}
      </figcaption>
    </figure>
  );
}
