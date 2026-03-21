# -*- mode: ruby -*-
# vi: set ft=ruby :

Vagrant.configure("2") do |config|
  config.vm.box = "cloud-image/ubuntu-24.04"
  config.vm.hostname = "nit-agent-loop"
  config.vm.synced_folder ".", "/workspace"

  host_codex_dir = File.expand_path("~/.codex", Dir.home)
  if Dir.exist?(host_codex_dir)
    config.vm.synced_folder host_codex_dir, "/mnt/host-codex"
  end

  config.vm.provider "virtualbox" do |virtualbox|
    virtualbox.name = "nit-agent-loop"
    virtualbox.memory = 5120
    virtualbox.cpus = 4
  end

  config.vm.provision "shell",
    path: "vagrant/provision.sh",
    privileged: true
end
