generate-db:
	cd ./backend && sqlc generate

# clear build files if exists 
clear-build:
	rm -rf ./files/dist
	rm -f ./xp
	rm -f ./files/database.db
	rm -f ./xp.exe

build-frontend:
	cd ./frontend && pnpm vite build --outDir ../files/dist/

build-db:
	cd ./backend && sqlc generate
	sqlite3 ./files/database.db < ./backend/schema/schema.sql

build-all:
	$(MAKE) clear-build
	$(MAKE) build-frontend
	$(MAKE) build-db

build-backend-linux:
	cd ./backend && go build -o ../xp

build-backend-windows:
	cd ./backend && \
		GOOS="windows" \
		GOARCH="amd64" \
		CGO_ENABLED="1"\
		CC="x86_64-w64-mingw32-gcc" \
		CXX="x86_64-w64-mingw32-g++" \
		go build -o ../xp.exe

clean-run:
	$(MAKE) build-all
	cd ./backend && go run . -media-path=../files

run:
	cd ./backend && go run . -media-path=../files

build-win-on-linux:
	$(MAKE) build-all
# we can't use the output executable to ingest
	$(MAKE) build-backend-windows

build-linux:
	$(MAKE) build-all
	$(MAKE) build-backend-linux

# NOTE: this is used for dev and should not be used for prod
bundle:
	zip -r release.zip xp.exe files/

