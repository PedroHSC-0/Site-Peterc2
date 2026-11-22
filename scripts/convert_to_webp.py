# -*- coding: utf-8 -*-
"""
Conversor e Otimizador de Imagens para WebP (Pigpenfan).

Converte todas as imagens que não são `.webp` (JPG, JPEG, PNG, BMP, TIFF, etc.)
para `.webp` otimizadas, mantendo o mesmo nome-base na pasta de origem.

Uso:
    python scripts/convert_to_webp.py --dry-run
    python scripts/convert_to_webp.py
    python scripts/convert_to_webp.py --keep-originals --quality 85
"""

import os
import sys
import shutil
import argparse
from PIL import Image, ImageOps

ROOT_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DEFAULT_IMAGES_DIR = os.path.join(ROOT_DIR, 'assets', 'imagens')
BACKUP_DIR = os.path.join(os.path.expanduser('~'), 'Documents', 'Site-Peterc2-Backups', 'imagens_backup')

SOURCE_EXTENSIONS = {'.jpg', '.jpeg', '.jfif', '.png', '.bmp', '.tif', '.tiff'}
PROTECTED_FILENAMES = {'pwa-icon-192.png', 'pwa-icon-512.png'}


def get_optimization_profile(rel_path, custom_quality=None, custom_max_dim=None):
    """Retorna (max_dim, width_only, quality) de acordo com a subpasta da imagem."""
    parts = {p.lower() for p in rel_path.replace('\\', '/').split('/') if p}

    if 'icones' in parts:
        max_dim, width_only, quality = 600, False, 88
    elif 'capas' in parts or 'merch' in parts:
        max_dim, width_only, quality = 1200, False, 88
    elif 'background' in parts:
        max_dim, width_only, quality = 1920, True, 82
    else:
        max_dim, width_only, quality = 1600, False, 85

    if custom_max_dim is not None:
        max_dim = custom_max_dim
        width_only = False

    if custom_quality is not None:
        quality = custom_quality

    return max_dim, width_only, quality


def compute_target_size(width, height, max_dim, width_only):
    """Calcula nova resolução sem ampliar a imagem original."""
    if max_dim <= 0:
        return width, height

    if width_only:
        if width > max_dim:
            ratio = max_dim / width
            return max_dim, max(1, int(round(height * ratio)))
        return width, height

    largest = max(width, height)
    if largest > max_dim:
        ratio = max_dim / largest
        return max(1, int(round(width * ratio))), max(1, int(round(height * ratio)))
    return width, height


def backup_original(fpath, target_dir, backup_root):
    """Copia o arquivo original para a pasta de backup sem sobrescrever backups existentes."""
    abs_fpath = os.path.abspath(fpath)
    abs_default = os.path.abspath(DEFAULT_IMAGES_DIR)

    try:
        is_inside_default = os.path.commonpath([abs_fpath, abs_default]) == abs_default
    except ValueError:
        is_inside_default = False

    if is_inside_default:
        rel_backup = os.path.relpath(abs_fpath, abs_default)
    else:
        rel_backup = os.path.join('_custom', os.path.relpath(abs_fpath, os.path.abspath(target_dir)))

    backup_path = os.path.join(backup_root, rel_backup)
    if os.path.exists(backup_path):
        return backup_path, False

    os.makedirs(os.path.dirname(backup_path), exist_ok=True)
    shutil.copy2(abs_fpath, backup_path)
    return backup_path, True


def format_size_change(orig_bytes, new_bytes):
    """Formata variação percentual entre o arquivo original e o WebP gerado."""
    if orig_bytes <= 0:
        return "0.0%"
    diff_pct = ((orig_bytes - new_bytes) / orig_bytes) * 100.0
    if diff_pct >= 0:
        return f"-{diff_pct:.1f}%"
    return f"+{abs(diff_pct):.1f}%"


def convert_directory(
    target_dir,
    *,
    dry_run=False,
    keep_originals=False,
    overwrite=False,
    include_pwa=False,
    no_backup=False,
    custom_quality=None,
    custom_max_dim=None,
    backup_root=BACKUP_DIR,
):
    """Converte imagens não-WebP de target_dir para .webp otimizadas mantendo o nome-base."""
    abs_target = os.path.abspath(target_dir)
    if not os.path.isdir(abs_target):
        raise FileNotFoundError(f"Diretório não encontrado: {abs_target}")

    stats = {
        'converted': 0,
        'skipped_protected': 0,
        'skipped_existing': 0,
        'errors': 0,
        'bytes_before': 0,
        'bytes_after': 0,
    }

    mode_label = "[DRY-RUN] " if dry_run else ""
    print(f"🖼️  {mode_label}Buscando imagens não-WebP em: {abs_target}")

    candidates = []
    for root, dirs, files in os.walk(abs_target):
        dirs[:] = sorted(d for d in dirs if d != 'imagens_backup')
        for fname in sorted(files):
            if '.tmp.' in fname.lower():
                continue
            ext = os.path.splitext(fname)[1].lower()
            if ext in SOURCE_EXTENSIONS:
                candidates.append(os.path.join(root, fname))

    if not candidates:
        print("✨ Nenhuma imagem não-WebP encontrada para conversão.")
        return stats

    for fpath in candidates:
        fname = os.path.basename(fpath)
        try:
            rel_display = os.path.relpath(fpath, ROOT_DIR)
        except ValueError:
            rel_display = os.path.relpath(fpath, abs_target)

        if fname.lower() in PROTECTED_FILENAMES and not include_pwa:
            print(f" 🔒 Pulado (ícone PWA protegido): {rel_display}")
            stats['skipped_protected'] += 1
            continue

        dest_path = os.path.splitext(fpath)[0] + '.webp'
        try:
            dest_display = os.path.relpath(dest_path, ROOT_DIR)
        except ValueError:
            dest_display = os.path.relpath(dest_path, abs_target)

        if os.path.exists(dest_path) and not overwrite:
            print(f" ⚠️  Pulado (destino já existe; use --overwrite para substituir): {rel_display} -> {dest_display}")
            stats['skipped_existing'] += 1
            continue

        rel_profile_path = os.path.relpath(fpath, os.path.dirname(abs_target))
        max_dim, width_only, quality = get_optimization_profile(
            rel_profile_path,
            custom_quality=custom_quality,
            custom_max_dim=custom_max_dim,
        )

        orig_size = os.path.getsize(fpath)

        if dry_run:
            try:
                with Image.open(fpath) as src:
                    im = ImageOps.exif_transpose(src)
                    w, h = im.size
                new_w, new_h = compute_target_size(w, h, max_dim, width_only)
                print(
                    f" 🔍 [DRY-RUN] {rel_display} -> {dest_display} | "
                    f"{orig_size / 1024:6.1f} KB | {w}x{h} -> {new_w}x{new_h} | q={quality}"
                )
            except Exception as exc:
                print(f" ❌ Erro ao inspecionar {rel_display}: {exc}")
                stats['errors'] += 1
            continue

        temp_path = dest_path + '.tmp.webp'
        try:
            with Image.open(fpath) as src:
                im = ImageOps.exif_transpose(src)
                im.load()
                w, h = im.size

                has_alpha = im.mode in ('RGBA', 'LA') or (
                    im.mode == 'P' and 'transparency' in im.info
                )
                target_mode = 'RGBA' if has_alpha else 'RGB'
                if im.mode != target_mode:
                    im = im.convert(target_mode)

                new_w, new_h = compute_target_size(w, h, max_dim, width_only)
                if (new_w, new_h) != (w, h):
                    im_out = im.resize((new_w, new_h), Image.Resampling.LANCZOS)
                else:
                    im_out = im.copy()

            im_out.save(temp_path, format='WEBP', quality=quality, method=6)
            os.replace(temp_path, dest_path)

            if not (os.path.isfile(dest_path) and os.path.getsize(dest_path) > 0):
                raise IOError(f"Arquivo WebP gerado é inválido ou vazio: {dest_path}")

            new_size = os.path.getsize(dest_path)

            if not keep_originals:
                if not no_backup:
                    backup_original(fpath, abs_target, backup_root)
                os.remove(fpath)

            stats['converted'] += 1
            stats['bytes_before'] += orig_size
            stats['bytes_after'] += new_size
            pct_str = format_size_change(orig_size, new_size)
            action_suffix = " (original mantido)" if keep_originals else ""
            print(
                f" ✨ {rel_display} -> {dest_display}: "
                f"{orig_size / 1024:6.1f} KB -> {new_size / 1024:5.1f} KB ({pct_str}) | "
                f"{w}x{h} -> {new_w}x{new_h}{action_suffix}"
            )
        except Exception as exc:
            print(f" ❌ Erro ao converter {rel_display}: {exc}")
            stats['errors'] += 1
        finally:
            if os.path.exists(temp_path):
                os.remove(temp_path)

    print("\n📊 Resumo:")
    if dry_run:
        print(f"   Elegíveis inspecionadas: {len(candidates) - stats['skipped_protected'] - stats['skipped_existing'] - stats['errors']}")
    else:
        print(f"   Convertidas: {stats['converted']}")
        saved_kb = (stats['bytes_before'] - stats['bytes_after']) / 1024.0
        print(f"   Diferença total de tamanho: {saved_kb:+.1f} KB")
    print(f"   Puladas (PWA protegido): {stats['skipped_protected']}")
    print(f"   Puladas (destino existente): {stats['skipped_existing']}")
    print(f"   Erros: {stats['errors']}")
    if not dry_run and not keep_originals and not no_backup and stats['converted'] > 0:
        print(f"   Originais preservados em: {backup_root}")

    return stats


def parse_args(argv=None):
    parser = argparse.ArgumentParser(
        description="Converte imagens não-WebP para WebP otimizado mantendo o mesmo nome-base."
    )
    parser.add_argument(
        '--dir',
        default=DEFAULT_IMAGES_DIR,
        help="Pasta alvo para varredura recursiva (padrão: assets/imagens).",
    )
    parser.add_argument(
        '--dry-run',
        action='store_true',
        help="Simula e lista o que seria convertido ou pulado sem alterar arquivos.",
    )
    parser.add_argument(
        '--keep-originals',
        action='store_true',
        help="Mantém os arquivos originais após gerar os arquivos .webp.",
    )
    parser.add_argument(
        '--overwrite',
        action='store_true',
        help="Permite sobrescrever um arquivo .webp já existente com o mesmo nome.",
    )
    parser.add_argument(
        '--include-pwa',
        action='store_true',
        help="Inclui pwa-icon-192.png e pwa-icon-512.png na conversão.",
    )
    parser.add_argument(
        '--no-backup',
        action='store_true',
        help="Não copia originais para a pasta de backup antes de removê-los.",
    )
    parser.add_argument(
        '--quality',
        type=int,
        default=None,
        help="Sobrescreve a qualidade WebP padrão da pasta (1 a 100).",
    )
    parser.add_argument(
        '--max-dim',
        type=int,
        default=None,
        help="Sobrescreve a dimensão máxima (largura/altura em px) da pasta.",
    )

    args = parser.parse_args(argv)
    if args.quality is not None and not (1 <= args.quality <= 100):
        parser.error("--quality deve estar entre 1 e 100.")
    if args.max_dim is not None and args.max_dim <= 0:
        parser.error("--max-dim deve ser maior que zero.")
    return args


def main(argv=None):
    args = parse_args(argv)
    try:
        stats = convert_directory(
            args.dir,
            dry_run=args.dry_run,
            keep_originals=args.keep_originals,
            overwrite=args.overwrite,
            include_pwa=args.include_pwa,
            no_backup=args.no_backup,
            custom_quality=args.quality,
            custom_max_dim=args.max_dim,
        )
    except Exception as exc:
        print(f"❌ Falha: {exc}")
        sys.exit(1)

    if stats['errors'] > 0:
        sys.exit(1)


if __name__ == '__main__':
    main()
