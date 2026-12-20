import { localePath } from "../i18n";
import { getTool } from "../tools/registry";
import type { Locale } from "../tools/types";

type Pair = [en: string, it: string];
interface Guide {
  id: string;
  slug: Pair;
  title: Pair;
  intro: Pair;
  steps: [tool: string, label: Pair, detail: Pair][];
  check: Pair;
}

export const guides: Guide[] = [
  {
    id: "application",
    slug: ["photo-for-application", "foto-per-domanda"],
    title: ["Prepare a photo for an application", "Prepara una foto per una domanda"],
    intro: ["Meet a form’s pixel and file size limits in three steps. Check the required aspect ratio, dimensions and maximum KB before starting.",
      "Rispetta le dimensioni in pixel e il limite in KB di un modulo. Prima di iniziare controlla le proporzioni, i pixel richiesti e il peso massimo."],
    steps: [
      ["image-crop", ["Frame the photo", "Ritaglia la foto"], ["Match the proportions first. For a 600 × 600 px photo, choose square and keep the full resolution.", "Parti dalle proporzioni. Per una foto di 600 × 600 px scegli il quadrato e mantieni la risoluzione originale."]],
      ["image-resize", ["Set the dimensions", "Imposta le dimensioni"], ["Enter the requested width in pixels. Keep proportions and check the resulting height before continuing.", "Inserisci la larghezza richiesta in pixel. Mantieni le proporzioni e controlla l’altezza ottenuta prima di continuare."]],
      ["image-target-size", ["Set the file limit", "Imposta il limite in KB"], ["Type the maximum KB shown on the form and select a format it accepts. For example, use JPG for a form that requires JPEG.", "Scrivi il massimo in KB indicato nel modulo e scegli un formato accettato. Per esempio, scegli JPG se il modulo richiede JPEG."]],
    ],
    check: ["Check both dimensions again. A tight KB limit can reduce the pixel count. If it does, use a simpler background or a different accepted format.", "Ricontrolla entrambe le dimensioni. Un limite in KB molto basso può ridurre i pixel. In quel caso prova uno sfondo più semplice o un altro formato accettato."],
  },
  {
    id: "email",
    slug: ["prepare-pdf-for-email", "preparare-pdf-per-email"],
    title: ["Prepare a PDF for email", "Prepara un PDF per email"],
    intro: ["Remove extra pages, turn sideways scans upright and make a smaller attachment without uploading it.", "Elimina pagine superflue, raddrizza le scansioni e riduci il peso dell’allegato sul tuo dispositivo."],
    steps: [
      ["pdf-organize", ["Check the pages", "Controlla le pagine"], ["Read the thumbnails in order. Rotate sideways sheets, delete blank backs and save the PDF.", "Controlla le miniature in ordine. Ruota i fogli di lato, elimina i retri vuoti e salva il PDF."]],
      ["pdf-compress/for-email", ["Compress the attachment", "Comprimi l’allegato"], ["Start with the smallest file setting. If a stamp or small print becomes hard to read, use a higher quality setting.", "Inizia con il file più leggero. Se un timbro o le scritte piccole diventano illeggibili, aumenta la qualità."]],
    ],
    check: ["Open the downloaded copy and check the page count and small print before attaching it. Keep the original for your records.", "Apri la copia scaricata e controlla il numero di pagine e il testo piccolo prima di allegarla. Conserva l’originale."],
  },
  {
    id: "scan",
    slug: ["photos-to-searchable-pdf", "foto-in-pdf-ricercabile"],
    title: ["Turn photos into a searchable PDF", "Trasforma le foto in un PDF ricercabile"],
    intro: ["Combine phone photos of printed pages and add a text layer so you can search inside the PDF. Works with English and Italian text.", "Unisci le foto di pagine stampate e aggiungi un livello di testo per cercare le parole nel PDF. Funziona in italiano e inglese."],
    steps: [
      ["image-to-pdf", ["Assemble the pages", "Componi le pagine"], ["Turn sideways photos upright in your photo app first. Add one photo per page in reading order and create the PDF.", "Prima raddrizza le foto nell’app che usi per modificarle. Aggiungi una foto per pagina nell’ordine di lettura e crea il PDF."]],
      ["ocr/pdf", ["Read the scanned text", "Riconosci il testo"], ["Choose the language on the page, include all the pages you need and run OCR. Download the searchable PDF.", "Scegli la lingua del testo, includi tutte le pagine che ti servono e avvia il riconoscimento. Scarica il PDF ricercabile."]],
    ],
    check: ["Search for a distinctive word on the last page. Compare names and numbers with the original because OCR can misread them.", "Cerca una parola particolare nell’ultima pagina. Confronta nomi e numeri con l’originale perché il riconoscimento può sbagliare."],
  },
  {
    id: "carousel",
    slug: ["instagram-carousel", "carosello-instagram"],
    title: ["Fit photos for an Instagram carousel", "Adatta le foto per un carosello Instagram"],
    intro: ["Give portrait, square and landscape photos the same 1080 × 1350 px frame while keeping everyone in the picture.", "Dai alle foto verticali, quadrate e orizzontali lo stesso formato di 1080 × 1350 px senza tagliare nessuno."],
    steps: [
      ["image-fit/4-5", ["Frame the whole set", "Adatta tutte le foto"], ["Select up to 50 photos together. Keep the 4:5 frame at 1080 px wide and choose a blurred or solid background. Open each preview, then download the ZIP.", "Seleziona fino a 50 foto insieme. Mantieni il formato 4:5 a 1080 px di larghezza e scegli uno sfondo sfocato o uniforme. Apri le anteprime, poi scarica lo ZIP."]],
    ],
    check: ["Extract the ZIP and order your slides before posting. For screenshots, a plain background keeps text easier to read.", "Estrai lo ZIP e ordina le immagini prima di pubblicarle. Per le schermate, uno sfondo uniforme aiuta a leggere il testo."],
  },
  {
    id: "privacy",
    slug: ["hide-personal-details-in-photos", "nascondere-dati-nelle-foto"],
    title: ["Hide personal details in a photo", "Nascondi i dati personali in una foto"],
    intro: ["Cover visible details in a screenshot or photo and check for GPS coordinates and other embedded information before sharing.", "Copri i dati visibili in una schermata o foto e controlla le coordinate GPS e le altre informazioni incorporate prima di condividerla."],
    steps: [
      ["image-redact", ["Cover sensitive areas", "Copri le parti sensibili"], ["Use solid boxes over names, addresses, barcodes and faces. Save as JPG, PNG or WebP for the next step. Zoom in to check the edges.", "Usa riquadri pieni su nomi, indirizzi, codici a barre e volti. Per il passaggio successivo salva in JPG, PNG o WebP. Ingrandisci il risultato e controlla i bordi."]],
      ["exif-remover", ["Check metadata", "Controlla i metadati"], ["Inspect the edited file for location and device details. The first step may already have removed them. Strip any remaining supported metadata.", "Verifica se nel file modificato restano dati sulla posizione o sul dispositivo. Il primo passaggio potrebbe averli già rimossi. Elimina i metadati supportati rimasti."]],
    ],
    check: ["Check the filename too. A name or account number in the filename can still identify someone.", "Controlla anche il nome del file. Un nome o un numero di conto nel titolo può ancora identificare una persona."],
  },
  {
    id: "invoice",
    slug: ["italian-invoice-p7m-to-pdf", "fattura-xml-p7m-in-pdf"],
    title: ["Read an Italian .xml.p7m invoice as a PDF", "Leggi una fattura .xml.p7m in PDF"],
    intro: ["Open a signed Italian e-invoice and create a readable PDF copy. For a plain FatturaPA XML file, go straight to the second step.", "Apri una fattura elettronica firmata e crea una copia leggibile in PDF. Se hai già il file XML FatturaPA, vai direttamente al secondo passaggio."],
    steps: [
      ["p7m-opener", ["Open the signed file", "Apri il file firmato"], ["Select the .xml.p7m file and review the reported signature information. Continue when the document inside is a FatturaPA invoice.", "Seleziona il file .xml.p7m e controlla le informazioni sulla firma. Continua se il documento contenuto è una fattura FatturaPA."]],
      ["fattura-viewer/to-pdf", ["Save a readable copy", "Salva una copia leggibile"], ["Check the supplier, invoice number and total. Download the PDF for reading or printing.", "Controlla il fornitore, il numero della fattura e il totale. Scarica il PDF per leggerlo o stamparlo."]],
    ],
    check: ["Keep the original signed file. The PDF is a reading copy and does not carry the original signature.", "Conserva il file firmato originale. Il PDF è una copia di lettura e non contiene la firma originale."],
  },
];

export function localGuide(guide: Guide, locale: Locale) {
  const i = locale === "it" ? 1 : 0;
  const slug = guide.slug[i];
  return {
    id: guide.id, slug, path: localePath(locale, (i ? "guide/" : "guides/") + slug),
    title: guide.title[i], intro: guide.intro[i], check: guide.check[i],
    steps: guide.steps.map(([key, label, detail]) => {
      const [id, variant] = key.split("/");
      const tool = getTool(id!)!;
      const route = variant ? tool.variants!.find((v) => v.id === variant)! : tool;
      const path = localePath(locale, route.slug[locale]!);
      return { id: tool.id, variant, label: label[i], detail: detail[i], path, href: path + "#guide=" + guide.id };
    }),
  };
}
