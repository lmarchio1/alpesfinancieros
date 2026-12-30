import heroMountains from '../assets/hero-mountains.webp'
// En el celular la foto se recorta por los costados (object-cover sobre una caja angosta):
// a 480 px de ancho se ve el 52% central, y a 375 px el 37%. Esta versión es ese centro
// (60% del ancho, con margen), con la misma resolución que el original en la parte que se
// ve: pesa 473 KB contra 587 KB y es lo primero que baja la página. Se guardó con calidad
// 94 (PSNR 46,5 dB contra el original: diferencia invisible).
import heroMountainsMovil from '../assets/hero-mountains-movil.webp'

export default function Hero() {
  return (
    <section id="inicio" className="relative overflow-hidden bg-[#050b1a]">
      <picture>
        <source media="(max-width: 480px)" srcSet={heroMountainsMovil} />
        <img
          src={heroMountains}
          alt="Cordillera nevada"
          className="absolute inset-0 h-full w-full animate-hero-abrir object-cover motion-reduce:animate-none"
        />
      </picture>
      <div
        className="absolute inset-0"
        style={{
          background:
            'linear-gradient(100deg, rgba(5,11,26,0.94) 0%, rgba(9,23,46,0.82) 40%, rgba(14,42,82,0.45) 75%, rgba(14,42,82,0.25) 100%)',
        }}
      />

      <div className="relative mx-auto max-w-7xl px-4 py-24 sm:px-6 lg:px-8 lg:py-32">
        <div className="max-w-2xl">
          <h1
            className="animate-fade-up text-4xl font-bold tracking-tight text-white drop-shadow-sm motion-reduce:animate-none sm:text-5xl lg:text-6xl"
          >
            Gestión Financiera y Patrimonial con Visión Estratégica
          </h1>
          <p
            className="mt-6 animate-fade-up text-lg leading-relaxed text-slate-200 motion-reduce:animate-none"
            style={{ animationDelay: '150ms' }}
          >
            Alpes Estados Financieros es un Multi-Family Office independiente orientado a
            preservar y optimizar el patrimonio familiar y corporativo a través de una
            planificación fiscal eficiente, una administración integral de tesorería y una amplia
            perspectiva global y local.
          </p>
          <div
            className="mt-8 flex animate-fade-up flex-wrap gap-4 motion-reduce:animate-none"
            style={{ animationDelay: '300ms' }}
          >
            <a
              href="#gestion"
              className="rounded-lg bg-brand-600 px-5 py-3 text-sm font-semibold text-white shadow-sm transition-colors hover:bg-brand-700"
            >
              Conocer la gestión patrimonial
            </a>
            <a
              href="#cotizaciones"
              className="rounded-lg bg-white/10 px-5 py-3 text-sm font-semibold text-white ring-1 ring-inset ring-white/20 backdrop-blur transition-colors hover:bg-white/20"
            >
              Ver indicadores de mercado
            </a>
          </div>
        </div>
      </div>
    </section>
  )
}
