# Checklist de release — Polv

Processo para publicar uma versão do app desktop, da CLI e dos pacotes Linux.

## 1. Decisões antes da primeira publicação

- [x] Licença MIT adicionada em `LICENSE` e referenciada no `README.md`.
- [ ] Tornar o repositório público (`gh repo edit jnta/polv --visibility public`) quando os
      históricos, arquivos e capturas estiverem revisados. Repositório privado faz os links
      de release retornarem 404 para outras pessoas.
- [ ] Alinhar o branch padrão do GitHub (`main`) com o branch de desenvolvimento atual.
      Estado verificado em 2026-12-23: o branch local `polv` está 58 commits à frente de
      `origin/polv`; `origin/main` está atrás. Atualize `main` por fast-forward antes do
      release (`git push origin HEAD:main`) e mantenha `polv` sincronizado se ainda for usado.
- [ ] Revisar a descrição e os tópicos do repositório no GitHub.

## 2. Versão e validação

- [ ] Conferir a versão `0.1.0` (ou a próxima versão) em todos os lugares:
  - `Cargo.toml` (`workspace.package.version`)
  - `apps/desktop/src-tauri/tauri.conf.json` (`version`)
  - `package.json` e `apps/desktop/package.json` (`version`)
- [ ] Verificar que a árvore de trabalho está limpa (`git status`).
- [ ] Rodar a verificação completa:

  ```bash
  bash scripts/check.sh
  ```

  O resultado deve terminar com todos os testes Rust, Vitest e Playwright E2E passando.

- [ ] Revisar o `README.md` e o texto das notas da versão (`CHANGELOG.md`).

## 3. Build dos pacotes

```bash
export PATH="$HOME/.cargo/bin:$PATH"
npm --prefix apps/desktop run tauri -- build
```

Conferir os artefatos:

- `target/release/bundle/deb/Polv_0.1.0_amd64.deb`
- `target/release/bundle/appimage/Polv_0.1.0_amd64.AppImage`
- `target/release/polv` (CLI incluída nos pacotes)

Verificações mínimas:

```bash
target/release/polv --version
ls -lh target/release/bundle/deb/Polv_0.1.0_amd64.deb \
       target/release/bundle/appimage/Polv_0.1.0_amd64.AppImage
```

Gerar checksums com os nomes dos anexos (sem prefixo de pasta), para que
`sha256sum -c SHA256SUMS` funcione na pasta em que os arquivos forem baixados:

```bash
cd /home/jnta/Code/polv
(
  cd target/release/bundle/deb && sha256sum Polv_0.1.0_amd64.deb
  cd ../appimage && sha256sum Polv_0.1.0_amd64.AppImage
) > target/release/bundle/SHA256SUMS
```

## 4. Commit, tag e push

- [ ] Commitar as alterações de documentação/versão (se houver) com mensagem convencional.
- [ ] Criar a tag anotada:

  ```bash
  git tag -a v0.1.0 -m "Polv 0.1.0"
  ```

- [ ] Enviar branch e tag:

  ```bash
  git push origin HEAD:main
  git push origin v0.1.0
  ```

## 5. Criar o GitHub Release

Com a tag já enviada e os pacotes gerados:

```bash
cd /home/jnta/Code/polv
gh release create v0.1.0 \
  target/release/bundle/deb/Polv_0.1.0_amd64.deb \
  target/release/bundle/appimage/Polv_0.1.0_amd64.AppImage \
  target/release/bundle/SHA256SUMS \
  --title "Polv 0.1.0" \
  --notes-file CHANGELOG.md \
  --latest
```

- [ ] Conferir a página do release com `gh release view v0.1.0`.
- [ ] Confirmar que o README aponta para a página correta de releases.

## 6. Verificação pós-publicação

- [ ] Baixar os três anexos pela página pública do release (não pelos arquivos locais).
- [ ] Rodar `sha256sum -c SHA256SUMS`.
- [ ] Instalar o `.deb` em uma máquina/ambiente limpo (ou executar o AppImage) e abrir o app.
- [ ] Smoke test: onboarding, carregar workspace de exemplo, criar board/nota, abrir Sala da
      Task, abrir Configurações › Integrações, ver Fábrica vazia e executar `polv --version`.
- [ ] Se houver OpenCode local disponível, validar uma sessão real e uma ordem da Fábrica.

## Observações

- O identificador Tauri é `dev.polv.app`, então os dados locais ficam em
  `~/.local/share/polv/` e `~/.config/dev.polv.app/`. Não altere o identificador sem plano de
  migração para não separar os dados de quem já usa o app.
- Assinatura de código e auto-update ficaram fora do MVP; se forem adicionados depois,
  atualizar também o README e o checklist.
